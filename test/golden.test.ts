import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { defineDiagnostics } from "nostics";
import { describe, expect, it } from "vite-plus/test";
import { detect } from "../src/detect.ts";
import { actionRequired } from "../src/envelope.ts";
import { type DiagnosticLike, nosticsFormatter } from "../src/nostics.ts";
import { createOut } from "../src/out.ts";
import type { Env, Io } from "../src/types.ts";
import { check } from "./golden/check.ts";

const golden = (name: string) => readFileSync(join(import.meta.dirname, "golden", name), "utf8");

interface Recorded {
  io: Io;
  /** Every write in order, tagged by stream. */
  writes: string[];
  stdout(): string;
  stderr(): string;
}

/** Streams that record each write; on a TTY, each write that ends in a prompt gets `answers` in turn. */
function record(env: Env, tty: boolean, answers: string[] = []): Recorded {
  const writes: string[] = [];
  const stdin = Object.assign(new PassThrough(), { isTTY: tty });
  const sink = (name: "stdout" | "stderr") => ({
    isTTY: tty,
    columns: 120,
    write(chunk: string) {
      writes.push(`${name}:${chunk}`);
      if (name === "stderr" && chunk.startsWith("? ")) {
        const answer = answers.shift();
        setImmediate(() => (answer === undefined ? stdin.end() : stdin.write(`${answer}\n`)));
      }
      return true;
    },
  });
  const of = (name: string) =>
    writes
      .filter((w) => w.startsWith(`${name}:`))
      .map((w) => w.slice(name.length + 1))
      .join("");
  return {
    io: { env, stdout: sink("stdout"), stderr: sink("stderr"), stdin, now: () => 0 },
    writes,
    stdout: () => of("stdout"),
    stderr: () => of("stderr"),
  };
}

describe("one command, five readers", () => {
  it("a person at a terminal sees the findings before the prompt, then the rest", async () => {
    const run = record({ TERM: "xterm-256color", NO_COLOR: "1" }, true, [""]);
    expect(await check([], run.io)).toBe(1);
    expect(run.stdout()).toBe(golden("terminal.stdout.txt"));
    expect(run.stderr()).toBe(golden("terminal.stderr.txt"));
    const prompt = run.writes.findIndex((w) => w.startsWith("stderr:? "));
    const rows = run.writes.findIndex((w) => w.includes("ACME010"));
    const after = run.writes.findIndex((w) => w.includes("next: acme explain"));
    expect(rows).toBeGreaterThanOrEqual(0);
    expect(rows).toBeLessThan(prompt);
    expect(after).toBeGreaterThan(prompt);
  });

  it("GitHub Actions gets text, annotations on stderr, and the --fix next line", async () => {
    const run = record({ CI: "true", GITHUB_ACTIONS: "true" }, false);
    expect(await check([], run.io)).toBe(1);
    expect(run.stdout()).toBe(golden("actions.stdout.txt"));
    expect(run.stderr()).toBe(golden("actions.stderr.txt"));
  });

  it("an agent gets the compact report and nothing on stderr", async () => {
    const run = record({ AI_AGENT: "claude-code" }, false);
    expect(await check([], run.io)).toBe(1);
    expect(run.stdout()).toBe(golden("agent.stdout.txt"));
    expect(run.stderr()).toBe("");
  });

  it("--format json gets one document", async () => {
    const run = record({}, false);
    expect(await check(["--format", "json"], run.io)).toBe(1);
    expect(run.stdout()).toBe(golden("json.stdout.json"));
    expect(run.stderr()).toBe("");
  });

  it("--format jsonl gets one record per line", async () => {
    const run = record({}, false);
    expect(await check(["--format", "jsonl"], run.io)).toBe(1);
    expect(run.stdout()).toBe(golden("jsonl.stdout.jsonl"));
    expect(run.stderr()).toBe("");
  });
});

describe("an action_required failure, in each format", () => {
  const deploy = (env: Env, argv: string[]) => {
    const run = record(env, false);
    const out = createOut({
      tool: "acme",
      command: "deploy",
      version: "1.2.0",
      argv: ["--prod", ...argv],
      io: run.io,
    });
    const code = out.fail(
      actionRequired(
        "Account is required.",
        [
          {
            field: "account",
            flag: "--account",
            env: "ACME_ACCOUNT",
            choices: ["personal", "team"],
          },
        ],
        {
          code: "ACME_INPUT",
          fix: "Pass --account.",
          rerun: "acme deploy --prod --account <account>",
        },
      ),
    );
    return { code, stdout: run.stdout(), stderr: run.stderr() };
  };

  it("text: a tree on stderr, nothing on stdout", () => {
    expect(deploy({}, [])).toEqual({
      code: 2,
      stdout: "",
      stderr: `✖ ACME_INPUT Account is required.
├▶ fix: Pass --account.
├▶ missing: --account (ACME_ACCOUNT), one of personal, team
╰▶ rerun: acme deploy --prod --account <account>
`,
    });
  });

  it("agent: the same lines on stdout, verdict first", () => {
    expect(deploy({ AI_AGENT: "claude-code" }, [])).toEqual({
      code: 2,
      stdout: `acme deploy: action required. ACME_INPUT Account is required.
fix: Pass --account.
missing: --account (ACME_ACCOUNT), one of personal, team
rerun: acme deploy --prod --account <account>
`,
      stderr: "",
    });
  });

  it("json: the design's document on stdout", () => {
    const { code, stdout, stderr } = deploy({}, ["--json"]);
    expect(code).toBe(2);
    expect(stderr).toBe("");
    expect(JSON.parse(stdout)).toEqual({
      schema: "acme.deploy/v1",
      status: "action_required",
      error: { code: "ACME_INPUT", fix: "Pass --account.", message: "Account is required." },
      missing: [
        { field: "account", flag: "--account", env: "ACME_ACCOUNT", choices: ["personal", "team"] },
      ],
      rerun: "acme deploy --prod --account <account>",
    });
  });

  it("jsonl: version, error and result records", () => {
    const { code, stdout, stderr } = deploy({}, ["--format", "jsonl"]);
    expect(code).toBe(2);
    expect(stderr).toBe("");
    const records = stdout
      .trimEnd()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(records.map((r) => r.type)).toEqual(["version", "error", "result"]);
    expect(records[1]).toMatchObject({
      code: "ACME_INPUT",
      rerun: "acme deploy --prod --account <account>",
    });
    expect(records[2]).toEqual({
      type: "result",
      status: "action_required",
      message: "Account is required.",
      data: {},
    });
  });
});

describe("failure guidance", () => {
  const build = (format: string, error: unknown) => {
    const run = record({ NO_COLOR: "1" }, false);
    const out = createOut({
      tool: "acme",
      command: "build",
      argv: ["--format", format],
      io: run.io,
    });
    expect(out.fail(error)).toBe(1);
    return { stdout: run.stdout(), stderr: run.stderr() };
  };

  it("keeps the agent verdict on line 1 without changing structured metadata", () => {
    const diagnostics = defineDiagnostics({
      codes: { ACME_CONFIG: { why: "Config is missing." } },
    });
    const file = "my\nproject/acme.config.ts:3:1";
    const error = diagnostics.ACME_CONFIG({ sources: [file] });
    expect(build("agent", error).stdout).toBe(
      "acme build: failed. ACME_CONFIG my project/acme.config.ts:3:1 Config is missing.\n",
    );
    expect(JSON.parse(build("json", error).stdout).error).toMatchObject({ file });
    const records = build("jsonl", error).stdout.trimEnd().split("\n");
    expect(JSON.parse(records[1]!)).toMatchObject({ type: "error", file });
  });

  it("flattens line breaks in a failure code in agent output", () => {
    const error = Object.assign(new Error("Config is missing."), { code: "ACME\rCONFIG" });
    expect(build("agent", error).stdout).toBe(
      "acme build: failed. ACME CONFIG Config is missing.\n",
    );
  });

  it("does not repeat an error code already present in the message", () => {
    let error: unknown;
    try {
      readFileSync(join(import.meta.dirname, "golden", "missing-config-for-enoent-test"));
    } catch (caught) {
      error = caught;
    }
    expect(error).toMatchObject({ code: "ENOENT" });
    expect(build("text", error).stderr).toMatch(/^✖ ENOENT: /);
    expect(build("agent", error).stdout).toMatch(/^acme build: failed\. ENOENT: /);
    expect(JSON.parse(build("json", error).stdout).error).toMatchObject({ code: "ENOENT" });
    const records = build("jsonl", error).stdout.trimEnd().split("\n");
    expect(JSON.parse(records[1]!)).toMatchObject({ type: "error", code: "ENOENT" });
  });
});

describe("Nuxt's NUXT_B4013 through nosticsFormatter", () => {
  // Nuxt 4.7.0's definition, reported the way its kit reporter gets it.
  const reported: DiagnosticLike[] = [];
  const diagnostics = defineDiagnostics({
    codes: {
      NUXT_B4013: {
        why: (p: { name: string; foundPath: string }) =>
          `A \`${p.name}\` middleware already exists at \`${p.foundPath}\`.`,
        fix: "Set `override: true` to replace it.",
        docs: false,
      },
    },
    reporters: [(d) => void reported.push(d)],
  });
  diagnostics.NUXT_B4013({ name: "auth", foundPath: "middleware/auth.ts" });
  const [diagnostic] = reported;

  it.each([
    ["agent", { AI_AGENT: "claude-code" }, false],
    ["actions", { CI: "true", GITHUB_ACTIONS: "true" }, false],
    ["terminal", { TERM: "xterm-256color" }, true],
  ] as const)("prints %s", (name, env, isTTY) => {
    const detection = detect({ env, stdout: { isTTY }, stderr: { isTTY }, stdin: { isTTY } });
    const format = nosticsFormatter(detection);
    expect(`${format(diagnostic!, { method: "warn" })}\n`).toBe(golden(`nuxt-b4013/${name}.txt`));
  });
});
