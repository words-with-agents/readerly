import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { parseArgs } from "node:util";
import { compileFunction } from "node:vm";
import { expect, it } from "vite-plus/test";
import {
  createOut,
  failure,
  FailureError,
  readerFlags,
  type Env,
  type Io,
  type OutOptions,
} from "../src/index.ts";
import { findings } from "./golden/check.ts";

const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8").replaceAll("\r\n", "\n");

/** The first `text` block after `heading`, a line of its own such as `**A coding agent**` or `#agent`. */
function sample(markdown: string, heading: string): string | undefined {
  const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return markdown.match(new RegExp(`^${escaped}\\n\\n?\`\`\`text\\n([\\s\\S]*?)\`\`\``, "m"))?.[1];
}

function goldens() {
  const stdout = read("test/golden/terminal.stdout.txt");
  // The prompt goes to stderr after the findings; the person answers `n`, and the rest of stdout follows.
  const split = stdout.lastIndexOf("\n\nnext:") + 1;
  const terminal =
    stdout.slice(0, split) + read("test/golden/terminal.stderr.txt") + "n\n" + stdout.slice(split);
  return {
    person: `$ acme check\n${terminal}`,
    agent: `$ acme check\n${read("test/golden/agent.stdout.txt")}`,
  };
}

it("the README's person and agent samples are exactly what acme check prints", () => {
  const readme = read("README.md");
  const { person, agent } = goldens();
  expect(sample(readme, "**A person at a terminal**")).toBe(person);
  expect(sample(readme, "**A coding agent**")).toBe(agent);
});

it("the docs landing hero shows the same person and agent samples, and the GitHub Actions lines", () => {
  const landing = read("docs/content/index.md");
  const { person, agent } = goldens();
  expect(sample(landing, "#person")).toBe(person);
  expect(sample(landing, "#agent")).toBe(agent);
  expect(sample(landing, "#actions")).toBe(read("test/golden/actions.stderr.txt"));
});

it("the landing hero's check.ts reports findings, honors confirmation, and renders usage errors", async () => {
  const snippet = read("docs/content/index.md").match(/^#code\n```ts\n([\s\S]*?)```/m)?.[1];
  expect(snippet).toBeDefined();
  const check = compileFunction(
    `return (async () => {\n${snippet!.replace(/^import .*;\n/gm, "")}\n})();`,
    [
      "process",
      "parseArgs",
      "createOut",
      "failure",
      "FailureError",
      "readerFlags",
      "scan",
      "applyFixes",
    ],
  );
  const run = async (env: Env, argv: string[] = [], answer?: string, exitCode = 1) => {
    const isTTY = answer !== undefined;
    const stdin = Object.assign(new PassThrough(), { isTTY });
    const output = { stdout: "", stderr: "" };
    const sink = (stream: keyof typeof output) => ({
      isTTY,
      write(text: string) {
        output[stream] += text;
        if (stream === "stderr" && text.startsWith("? ")) {
          setImmediate(() => stdin.end(`${answer}\n`));
        }
        return true;
      },
    });
    const io: Io = { env, stdin, stdout: sink("stdout"), stderr: sink("stderr"), now: () => 0 };
    const process = { argv: ["node", "check.ts", ...argv], exitCode: 0 };
    let applied = false;
    await check(
      process,
      parseArgs,
      (options: OutOptions) => createOut({ ...options, io }),
      failure,
      FailureError,
      readerFlags,
      () => findings,
      () => {
        applied = true;
      },
    );
    expect(process.exitCode).toBe(exitCode);
    return { ...output, applied };
  };

  const agent = { AI_AGENT: "claude-code" };
  expect((await run(agent)).stdout).toBe(read("test/golden/agent.stdout.txt"));
  expect((await run({ CI: "true", GITHUB_ACTIONS: "true" })).stderr).toBe(
    read("test/golden/actions.stderr.txt"),
  );
  expect((await run(agent, ["--fix"])).applied).toBe(true);
  expect((await run(agent, ["--", "--fix"])).applied).toBe(false);
  const terminal = await run({ TERM: "xterm-256color", NO_COLOR: "1" }, [], "y");
  expect(terminal.stderr).toBe(read("test/golden/terminal.stderr.txt"));
  expect(terminal.applied).toBe(true);

  const usage = await run({}, ["--json", "--fiz"], undefined, 2);
  expect(JSON.parse(usage.stdout)).toEqual({
    schema: "acme.check/v1",
    status: "failed",
    error: { message: expect.stringContaining("--fiz") },
  });
  expect(usage.stderr).toBe("");
  expect(usage.applied).toBe(false);
});
