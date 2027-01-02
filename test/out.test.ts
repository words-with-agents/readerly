import { spawn, spawnSync } from "node:child_process";
import { PassThrough } from "node:stream";
import { describe, expect, it } from "vite-plus/test";
import { createOut } from "../src/out.ts";
import type { Chunk, Detection, Io, RenderContext, RunState, StdinLike } from "../src/types.ts";

interface Sink {
  text: string;
  isTTY: boolean;
  write(chunk: string): boolean;
}

type FakeIo = Io & { stdout: Sink; stderr: Sink };

function sink(isTTY = false, onWrite?: (chunk: string) => void): Sink {
  return {
    text: "",
    isTTY,
    write(chunk) {
      this.text += chunk;
      onWrite?.(chunk);
      return true;
    },
  };
}

function pipeIo(stdin: StdinLike = { isTTY: false }): FakeIo {
  return { env: {}, stdout: sink(), stderr: sink(), stdin, now: () => 0 };
}

const terminal: Detection = {
  reader: "terminal",
  reason: "test",
  stdout: { isTTY: true, columns: 120 },
  stderr: { isTTY: true },
  stdin: { isTTY: true },
};

/** A render override that records each call and writes the part name. */
function recorder() {
  const calls: { run: RunState; ctx: RenderContext }[] = [];
  const render = (run: RunState, ctx: RenderContext): Chunk => {
    calls.push({ run, ctx });
    return { stdout: `[${run.part}]\n` };
  };
  return { calls, render };
}

describe("createOut", () => {
  it("exits 2 with the usage failure on a bad --format", () => {
    const io = pipeIo();
    const out = createOut({ tool: "acme", argv: ["--json", "--format", "yaml"], io });
    expect(out.profile.format).toBe("json");
    out.info("still collected");
    expect(out.end()).toBe(2);
    const doc = JSON.parse(io.stdout.text);
    expect(doc.status).toBe("failed");
    expect(doc.error.message).toBe(
      "--format yaml is not a format. Use one of: text, agent, json, jsonl.",
    );
  });

  it("keeps a good --format when --max-chars is bad, and fail() renders the stored failure", () => {
    const io = pipeIo();
    const out = createOut({ tool: "acme", argv: ["--format", "json", "--max-chars", "x"], io });
    expect(out.fail(new Error("later"))).toBe(2);
    expect(JSON.parse(io.stdout.text).error.message).toContain("--max-chars x");
  });

  it("works out the status and exit code from the diagnostics or the verdict", () => {
    const status = (build: (out: ReturnType<typeof createOut>) => number) => {
      const { calls, render } = recorder();
      const code = build(createOut({ tool: "acme", argv: [], io: pipeIo(), render }));
      return [code, calls[0]?.run.status];
    };
    expect(status((out) => out.end())).toEqual([0, "ok"]);
    expect(status((out) => (out.warn("w"), out.end()))).toEqual([0, "ok"]);
    expect(status((out) => (out.error("e"), out.end()))).toEqual([1, "failed"]);
    expect(status((out) => out.end({ status: "action_required" }))).toEqual([2, "action_required"]);
  });

  it("throws on a second end or fail", () => {
    const out = createOut({ tool: "acme", argv: ["--json"], io: pipeIo() });
    out.end();
    expect(() => out.end()).toThrow();
    expect(() => out.fail(new Error("x"))).toThrow();
  });

  it("keeps a fleet-style json document through a renderers override", () => {
    const io = pipeIo();
    const out = createOut<{ hosts: string[] }>({
      tool: "fleet",
      argv: ["--json"],
      io,
      renderers: {
        json: {
          render: (run) => ({
            stdout: `${JSON.stringify(
              run.failure
                ? { ok: false, error: run.failure.error.message }
                : { ok: true, ...run.result },
            )}\n`,
          }),
        },
      },
    });
    expect(out.fail(new Error("host unreachable"))).toBe(1);
    expect(io.stdout.text).toBe('{"ok":false,"error":"host unreachable"}\n');
  });

  it("hands every format to a whole render override, as Doctor does", () => {
    for (const format of ["text", "agent", "json", "sarif"]) {
      const io = pipeIo();
      const out = createOut<{ score: number }>({
        tool: "vite-doctor",
        argv: ["--format", format],
        formats: ["sarif"],
        io,
        render: (run, ctx) => ({ stdout: `${ctx.profile.format}:${run.result.score}\n` }),
      });
      out.set({ score: 9 });
      out.end();
      expect(io.stdout.text).toBe(`${format}:9\n`);
    }
  });

  it("throws at createOut for a format with no renderer, even one named like an Object method", () => {
    for (const format of ["toString", "constructor", "sarif"]) {
      expect(() =>
        createOut({ tool: "acme", argv: ["--format", format], formats: [format], io: pipeIo() }),
      ).toThrow(`No renderer for format ${format}.`);
    }
  });

  it("builds the rerun and schema without reader flags", () => {
    const { calls, render } = recorder();
    const out = createOut({
      tool: "acme",
      command: "check",
      argv: ["src", "--format=json", "--full", "--no-color", "-y", "--input", "{}", "my dir"],
      io: pipeIo(),
      render,
    });
    out.end();
    expect(calls[0]?.run.rerun).toBe("acme check src 'my dir'");
    expect(calls[0]?.run.schema).toBe("acme.check/v1");
  });

  it("caps rows only for a terminal reader on text without --full", () => {
    const maxRows = (argv: string[], detection?: Detection) => {
      const { calls, render } = recorder();
      const options = { tool: "acme", argv, io: pipeIo(), render, maxRows: 20 };
      createOut(detection ? { ...options, detection } : options).end();
      return calls[0]?.ctx.maxRows;
    };
    expect(maxRows([], terminal)).toBe(20);
    expect(maxRows(["--full"], terminal)).toBe(Infinity);
    expect(maxRows(["--json"], terminal)).toBe(Infinity);
    expect(maxRows([])).toBe(Infinity);
  });

  it("writes stdout before stderr and streams entries through a renderer's entry", () => {
    const order: string[] = [];
    const io: FakeIo = {
      ...pipeIo(),
      stdout: sink(false, (c) => order.push(`out:${c}`)),
      stderr: sink(false, (c) => order.push(`err:${c}`)),
    };
    const out = createOut({
      tool: "acme",
      argv: [],
      io,
      renderers: {
        text: {
          entry: (entry) => ({ stdout: `${entry.type}\n` }),
          render: (run) => ({ stdout: `end ${run.entries.length}\n`, stderr: "notes\n" }),
        },
      },
    });
    out.log("a");
    expect(order).toEqual(["out:log\n"]);
    out.next("acme fix");
    out.end();
    expect(order).toEqual(["out:log\n", "out:next\n", "out:end 2\n", "err:notes\n"]);
  });

  it("turns error, warn and info strings and records into diagnostics, and merges set", () => {
    const { calls, render } = recorder();
    const out = createOut<{ a: number; b: number }>({
      tool: "acme",
      argv: [],
      io: pipeIo(),
      render,
    });
    out.error("e");
    out.warn({ code: "W", message: "w", file: "x.ts" });
    out.info("i");
    out.diagnostic({ severity: "warn", message: "d" });
    out.set({ a: 1 });
    out.set({ b: 2 });
    out.end({ summary: "in 3 files" });
    const { run } = calls[0] as { run: RunState<{ a: number; b: number }> };
    expect(run.entries.map((e) => e.type === "diagnostic" && e.diagnostic)).toEqual([
      { severity: "error", message: "e" },
      { severity: "warn", code: "W", message: "w", file: "x.ts" },
      { severity: "info", message: "i" },
      { severity: "warn", message: "d" },
    ]);
    expect(run.counts).toEqual({ error: 1, warn: 2, info: 1 });
    expect(run.result).toEqual({ a: 1, b: 2 });
    expect(run.summary).toBe("in 3 files");
  });

  it("passes the result and counts to the summary option", () => {
    const { calls, render } = recorder();
    const out = createOut<{ files: number }>({
      tool: "acme",
      argv: [],
      io: pipeIo(),
      render,
      summary: (result, counts) => `${result.files} files, ${counts.warn} warn`,
    });
    out.warn("w");
    out.set({ files: 4 });
    out.end();
    expect(calls[0]?.run.summary).toBe("4 files, 1 warn");
  });

  it("streams text logs once unless quiet and holds diagnostics until the end", () => {
    for (const quiet of [false, true]) {
      const io = pipeIo();
      const out = createOut({ tool: "acme", argv: quiet ? ["--quiet"] : [], io });
      out.log("Applied 2 fixes.");
      out.warn("skipped");
      expect(io.stdout.text).toBe(quiet ? "" : "Applied 2 fixes.\n");
      out.end();
      expect(io.stdout.text).toContain("skipped");
      expect(io.stdout.text.match(/Applied/g) ?? []).toHaveLength(quiet ? 0 : 1);
    }
  });

  it("drops logs and infos from text with --quiet, and keeps counting them", () => {
    const { calls, render } = recorder();
    const out = createOut({ tool: "acme", argv: ["--quiet"], io: pipeIo(), render });
    out.log("chatter");
    out.info("notice");
    out.warn("kept");
    out.end();
    expect(calls[0]?.run.entries).toEqual([
      { type: "diagnostic", diagnostic: { severity: "warn", message: "kept" } },
    ]);
    expect(calls[0]?.run.counts).toEqual({ error: 0, warn: 1, info: 1 });
  });

  it("puts text output and verbose diagnostics on stderr with stderrOnly", () => {
    const io = pipeIo();
    const out = createOut({ tool: "acme", stderrOnly: true, argv: ["--verbose"], io });
    out.debug("verbose detail");
    out.log("exporting");
    out.warn("one row skipped");
    expect(out.end()).toBe(0);
    expect(io.stdout.text).toBe("");
    expect(io.stderr.text).toContain("format: text");
    expect(io.stderr.text).toContain("verbose detail\n");
    expect(io.stderr.text).toContain("exporting\n");
    expect(io.stderr.text).toContain("one row skipped");
  });

  it("keeps stderrOnly JSON failures parseable with --verbose", () => {
    const io = pipeIo();
    const out = createOut({ tool: "acme", stderrOnly: true, argv: ["--json", "--verbose"], io });
    expect(out.fail(new Error("boom"))).toBe(1);
    expect(io.stdout.text).toBe("");
    expect(JSON.parse(io.stderr.text).status).toBe("failed");
  });

  it("keeps stderrOnly JSONL records parseable with --verbose", () => {
    const io = pipeIo();
    const out = createOut({
      tool: "acme",
      stderrOnly: true,
      argv: ["--format", "jsonl", "--verbose"],
      io,
    });
    out.log("exporting");
    out.debug("verbose detail");
    expect(out.end()).toBe(0);
    expect(io.stdout.text).toBe("");
    const records = io.stderr.text
      .trimEnd()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(records.map((record) => record.type)).toEqual(["version", "log", "result"]);
  });

  it("writes debug and the profile's reasons on stderr only with --verbose", () => {
    const quiet = pipeIo();
    const a = createOut({ tool: "acme", argv: ["--json"], io: quiet });
    a.debug("hidden");
    a.end();
    expect(quiet.stderr.text).toBe("");

    const io = pipeIo();
    const out = createOut({ tool: "acme", argv: ["--json", "--verbose"], io });
    out.debug("one");
    out.debug("two");
    out.end();
    const lines = io.stderr.text.trimEnd().split("\n");
    expect(lines.slice(0, 4).map((l) => l.split(":")[0])).toEqual([
      "format",
      "color",
      "interactive",
      "budget",
    ]);
    expect(lines[0]).toBe("format: json (--json)");
    expect(lines.slice(4)).toEqual(["one", "two"]);
  });

  it("gives a no-op progress off text and real progress on text", () => {
    const io = pipeIo();
    const json = createOut({ tool: "acme", argv: ["--json"], io });
    const p = json.progress("Scanning");
    p.update({ done: 1, total: 2 });
    p.stop();
    expect(io.stderr.text).toBe("");

    const quiet = pipeIo();
    createOut({ tool: "acme", argv: ["--quiet"], io: quiet })
      .progress("Scanning")
      .update({ done: 1, total: 2 });
    expect(quiet.stderr.text).toBe("");

    let clock = 0;
    const text = { ...pipeIo(), now: () => (clock += 3000) };
    const live = createOut({ tool: "acme", argv: [], io: text }).progress("Scanning");
    live.update({ done: 1, total: 2 });
    live.stop();
    expect(text.stderr.text).toContain("Scanning");
  });

  it("forwards unit, intro and shortLabel from out.progress", () => {
    let clock = 0;
    const pipe = { ...pipeIo(), now: () => (clock += 3000) };
    const custom = createOut({ tool: "acme", argv: [], io: pipe }).progress("Fetching PRs", {
      unit: "pull requests",
      intro: "Checking GitHub",
    });
    custom.update({ done: 12, total: 90 });
    custom.stop();
    expect(pipe.stderr.text).toBe("Checking GitHub\nFetching PRs: 12 of 90 pull requests, 13%\n");

    let ttyClock = 0;
    const tty = {
      ...pipeIo(),
      stderr: { ...pipeIo().stderr, isTTY: true, columns: 18 },
      now: () => (ttyClock += 3000),
    };
    const narrow = createOut({ tool: "acme", argv: [], io: tty }).progress(
      "Fetching pull requests",
      { shortLabel: "PRs" },
    );
    narrow.update({ done: 1, total: 2 });
    narrow.stop();
    expect(tty.stderr.text).toContain("PRs: 50%");

    const quiet = pipeIo();
    createOut({ tool: "acme", argv: ["--quiet"], io: quiet })
      .progress("Fetching PRs", { unit: "pull requests", intro: "Checking GitHub" })
      .update({ done: 1, total: 2 });
    expect(quiet.stderr.text).toBe("");
  });
});

describe("createOut prompts", () => {
  it("adds a next line with the flag when a confirm takes its default", async () => {
    const io = pipeIo();
    const out = createOut({ tool: "acme", command: "check", argv: ["src", "--json"], io });
    const fix = await out.confirm({
      name: "fix",
      flag: "--fix",
      default: false,
      message: "Apply?",
      reason: "applies the fixes",
    });
    expect(fix).toBe(false);
    out.end();
    expect(JSON.parse(io.stdout.text).next).toEqual([
      { command: "acme check src --fix", reason: "applies the fixes" },
    ]);
  });

  it("adds a next line with a placeholder when an ask takes its default", async () => {
    const io = pipeIo();
    const out = createOut({ tool: "acme", command: "deploy", argv: ["--json"], io });
    expect(await out.ask({ name: "region", flag: "--region", default: "eu", message: "R" })).toBe(
      "eu",
    );
    out.end();
    expect(JSON.parse(io.stdout.text).next).toEqual([{ command: "acme deploy --region <region>" }]);
  });

  it("lets an action_required from a confirm reach out.fail", async () => {
    const io = pipeIo();
    const out = createOut({ tool: "acme", argv: ["--json"], io });
    const error = await out
      .confirm({ name: "delete", flag: "--delete", message: "Delete?" })
      .catch((e: unknown) => e);
    expect(out.fail(error)).toBe(2);
    expect(JSON.parse(io.stdout.text)).toMatchObject({
      status: "action_required",
      missing: [{ field: "delete", flag: "--delete" }],
    });
  });

  it("reads --input @- once for two asks", async () => {
    let reads = 0;
    const stdin: StdinLike = {
      isTTY: false,
      async *[Symbol.asyncIterator]() {
        reads++;
        yield '{"account":"team",';
        yield '"region":"eu"}';
      },
    };
    const out = createOut({
      tool: "acme",
      argv: ["--json", "--input", "@-"],
      io: pipeIo(stdin),
    });
    expect(await out.ask({ name: "account", message: "Account" })).toBe("team");
    expect(await out.ask({ name: "region", message: "Region" })).toBe("eu");
    expect(reads).toBe(1);
  });

  it("renders the head before a prompt and only the rest as the tail", async () => {
    const stdin = Object.assign(new PassThrough(), { isTTY: true });
    const events: string[] = [];
    const io: FakeIo = {
      env: { TERM: "xterm-256color" },
      stdout: sink(true, (c) => events.push(`out:${c}`)),
      stderr: sink(true, (c) => {
        events.push(`err:${c}`);
        if (c.startsWith("?")) setImmediate(() => stdin.write("y\n"));
      }),
      stdin,
      now: () => 0,
    };
    const { calls, render } = recorder();
    const out = createOut({ tool: "acme", argv: [], io, detection: terminal, render });
    out.error("before");
    expect(await out.confirm({ name: "fix", flag: "--fix", message: "Fix?" })).toBe(true);
    expect(await out.confirm({ name: "more", flag: "--more", message: "More?" })).toBe(true);
    out.log("after");
    out.end();
    expect(events).toEqual([
      "out:[head]\n",
      "err:? Fix? (y/N) ",
      "err:? More? (y/N) ",
      "out:[tail]\n",
    ]);
    expect(calls.map((c) => [c.run.part, c.run.entries.length, c.run.counts.error])).toEqual([
      ["head", 1, 1],
      ["tail", 1, 1],
    ]);
  });
});

/** A TTY io whose prompts get `answers` in turn. */
function ttyIo(answers: string[]): FakeIo {
  const stdin = Object.assign(new PassThrough(), { isTTY: true });
  return {
    env: { TERM: "xterm-256color", NO_COLOR: "1" },
    stdout: sink(true),
    stderr: sink(true, (c) => {
      if (c.startsWith("? ")) {
        const answer = answers.shift();
        setImmediate(() => (answer === undefined ? stdin.end() : stdin.write(`${answer}\n`)));
      }
    }),
    stdin,
    now: () => 0,
  };
}

describe("createOut, Sol phase 3 round 1", () => {
  it("rejects a confirm after a bad reader flag, before prompting", async () => {
    const io = ttyIo(["y"]);
    const out = createOut({ tool: "acme", argv: ["--format", "nope"], io, detection: terminal });
    const error = await out
      .confirm({ name: "fix", flag: "--fix", message: "Fix?" })
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ failure: { exitCode: 2 } });
    expect(io.stderr.text).not.toContain("?");
    expect(out.fail(error)).toBe(2);
  });

  it("uses the flag value without reading --input", async () => {
    const out = createOut({ tool: "acme", argv: ["--json", "--input", "{bad"], io: pipeIo() });
    expect(await out.ask({ name: "account", value: "team", message: "Account" })).toBe("team");
    expect(await out.confirm({ name: "fix", value: true, message: "Fix?" })).toBe(true);
  });

  it("gives a custom renderer the failure's status", () => {
    const { calls, render } = recorder();
    const out = createOut({ tool: "acme", argv: [], io: pipeIo(), render });
    expect(out.fail(new Error("boom"))).toBe(1);
    const usage = createOut({ tool: "acme", argv: ["--max-chars", "x"], io: pipeIo(), render });
    expect(usage.end()).toBe(2);
    expect(calls.map((c) => c.run.status)).toEqual(["failed", calls[1]!.run.failure!.status]);
    expect(calls[1]!.run.status).not.toBe("ok");
  });

  it("puts a required ask's rerun on the failure", async () => {
    const io = pipeIo();
    const out = createOut({ tool: "acme", command: "deploy", argv: ["--prod", "--json"], io });
    const error = await out
      .ask({ name: "account", flag: "--account", message: "Account" })
      .catch((e: unknown) => e);
    out.fail(error);
    expect(JSON.parse(io.stdout.text).rerun).toBe("acme deploy --prod --account <account>");
  });

  it("adds generated flags before --, and the exact name for requireExact", async () => {
    const io = pipeIo();
    const out = createOut({ tool: "acme", command: "rm", argv: ["--json", "--", "--literal"], io });
    await out.confirm({ name: "fix", flag: "--fix", default: false, message: "Fix?" });
    await out.confirm({
      name: "drop",
      flag: "--drop",
      requireExact: "my db",
      default: false,
      message: "Drop?",
    });
    out.end();
    expect(JSON.parse(io.stdout.text).next).toEqual([
      { command: "acme rm --fix -- --literal" },
      { command: "acme rm --drop 'my db' -- --literal" },
    ]);
  });

  it("prints next lines and an answer from before a prompt, and a verdict that changed after it", async () => {
    const io = ttyIo(["n"]);
    const out = createOut({ tool: "acme", argv: [], io, detection: terminal });
    out.next("acme explain <code>");
    out.write("Report.\n");
    await out.confirm({ name: "fix", flag: "--fix", message: "Fix?" });
    out.error("late");
    expect(out.end()).toBe(1);
    expect(io.stdout.text).toBe(
      "✔ no problems\n\nReport.\n\nnext: acme explain <code>\n\nerror  late\n\n✖ 1 error\n",
    );
  });

  it("can fail after an end whose render threw", () => {
    const io = pipeIo();
    const out = createOut<{ n: bigint }>({ tool: "acme", argv: ["--json"], io });
    out.set({ n: 1n });
    expect(() => out.end()).toThrow();
    expect(out.fail(new Error("Result is not JSON."))).toBe(1);
    expect(JSON.parse(io.stdout.text)).toMatchObject({ status: "failed" });
  });

  it("keeps jsonl's diagnostic type over a diagnostic's own type field", () => {
    const io = pipeIo();
    const out = createOut({ tool: "acme", argv: ["--format", "jsonl"], io });
    out.diagnostic({ severity: "warn", message: "m", type: "finding" } as never);
    out.end();
    expect(JSON.parse(io.stdout.text.split("\n")[1]!).type).toBe("diagnostic");
  });
});

describe("createOut, Sol phase 3 round 2", () => {
  it("prints findings added between two prompts before the second, and earlier ones once", async () => {
    const io = ttyIo(["n", "n"]);
    const events: string[] = [];
    const prompts = io.stderr;
    io.stdout = sink(true, (c) => events.push(`out:${c}`));
    io.stderr = sink(true, (c) => {
      events.push(`err:${c}`);
      prompts.write(c);
    });
    const out = createOut({ tool: "acme", argv: [], io, detection: terminal });
    out.warn("first");
    await out.confirm({ name: "a", flag: "--a", message: "A?" });
    out.error("second");
    await out.confirm({ name: "b", flag: "--b", message: "B?" });
    expect(out.end()).toBe(1);
    expect(events).toEqual([
      "out:⚠ 1 warning\n\nwarn   first\n",
      "err:? A? (y/N) ",
      "out:\nerror  second\n\n✖ 1 error, 1 warning\n",
      "err:? B? (y/N) ",
    ]);
  });

  it("lets end({ status: ok }) after a prompt replace the ✖ it printed", async () => {
    const io = ttyIo(["n"]);
    const out = createOut({ tool: "acme", argv: [], io, detection: terminal });
    out.error("tolerated");
    await out.confirm({ name: "fix", message: "Fix?" });
    expect(out.end({ status: "ok" })).toBe(0);
    expect(io.stdout.text).toBe("✖ 1 error\n\nerror  tolerated\n\n⚠ 1 error\n");
  });

  it("still writes jsonl's error and result records when the result can't be serialized", () => {
    const io = pipeIo();
    const out = createOut<{ n: bigint }>({ tool: "acme", argv: ["--format", "jsonl"], io });
    out.set({ n: 1n });
    expect(() => out.end()).toThrow();
    expect(out.fail(new Error("Result is not JSON."))).toBe(1);
    const records = io.stdout.text
      .trimEnd()
      .split("\n")
      .map((l) => JSON.parse(l));
    expect(records.map((r) => r.type)).toEqual(["version", "error", "result"]);
    expect(records[2].data).toEqual({});
  });

  it("serializes a failed jsonl run's result once, so a toJSON that works once still goes out", () => {
    const io = pipeIo();
    const out = createOut<{ data: object }>({ tool: "acme", argv: ["--format", "jsonl"], io });
    let calls = 0;
    out.set({
      data: {
        toJSON: () => {
          calls++;
          if (calls > 1) throw new Error("toJSON ran twice");
          return "once";
        },
      },
    });
    expect(out.fail(new Error("broke"))).toBe(1);
    const records = io.stdout.text
      .trimEnd()
      .split("\n")
      .map((l) => JSON.parse(l));
    expect(records.map((r) => r.type)).toEqual(["version", "error", "result"]);
    expect(records[2].data).toEqual({ data: "once" });
    expect(calls).toBe(1);
  });

  it("reports a failure when the summary callback threw", () => {
    const io = pipeIo();
    const out = createOut({
      tool: "acme",
      argv: ["--json"],
      io,
      summary: () => {
        throw new Error("summary broke");
      },
    });
    let error: unknown;
    try {
      out.end();
    } catch (e) {
      error = e;
    }
    expect(out.fail(error)).toBe(1);
    expect(JSON.parse(io.stdout.text).error.message).toBe("summary broke");
  });

  it("takes back an entry jsonl could not stream, so fail starts with the version record", () => {
    const io = pipeIo();
    const out = createOut({ tool: "acme", argv: ["--format", "jsonl"], io });
    let error: unknown;
    try {
      out.diagnostic({ severity: "error", message: "m", data: { n: 1n } });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(TypeError);
    expect(out.fail(error)).toBe(1);
    const records = io.stdout.text
      .trimEnd()
      .split("\n")
      .map((l) => JSON.parse(l));
    expect(records.map((r) => r.type)).toEqual(["version", "error", "result"]);
  });

  it("keeps everything for fail when a head render threw", async () => {
    const io = ttyIo(["n"]);
    const parts: [string, number][] = [];
    const out = createOut({
      tool: "acme",
      argv: [],
      io,
      detection: terminal,
      render: (run) => {
        parts.push([run.part, run.entries.length]);
        if (run.part === "head") throw new Error("head broke");
        return {};
      },
    });
    out.warn("w");
    const error = await out.confirm({ name: "fix", message: "Fix?" }).catch((e: unknown) => e);
    out.fail(error);
    expect(parts).toEqual([
      ["head", 1],
      ["whole", 1],
    ]);
  });

  it("prints an answer written again after a prompt, even when it is the same", async () => {
    const io = ttyIo(["n"]);
    const out = createOut({ tool: "acme", argv: [], io, detection: terminal });
    out.write("Same.\n");
    await out.confirm({ name: "fix", message: "Fix?" });
    out.write("Same.\n");
    out.end();
    expect(io.stdout.text).toBe("✔ no problems\n\nSame.\n\nSame.\n");
  });

  it("keeps jsonl's error tag over a failure's own type field", () => {
    const io = pipeIo();
    const out = createOut({ tool: "acme", argv: ["--format", "jsonl"], io });
    out.fail({
      status: "failed",
      exitCode: 1,
      error: { message: "m", type: "custom" },
    } as never);
    expect(JSON.parse(io.stdout.text.split("\n")[1]!).type).toBe("error");
  });

  it("with --verbose writes a chunk's stdout before the profile's reasons", () => {
    const events: string[] = [];
    const io = pipeIo();
    io.stdout = sink(false, () => events.push("out"));
    io.stderr = sink(false, () => events.push("err"));
    const out = createOut({ tool: "acme", argv: ["--verbose"], io });
    out.log("hi");
    expect(events[0]).toBe("out");
  });

  it("caps terminal text diagnostics per segment across prompts and keeps hidden counts exact", async () => {
    const io = ttyIo(["n"]);
    const out = createOut({ tool: "acme", argv: [], io, detection: terminal, maxRows: 2 });
    out.log("scanning");
    for (let i = 1; i <= 5; i++) out.warn(`w${i}`);
    await out.confirm({ name: "more", flag: "--more", message: "More?" });
    for (let i = 1; i <= 4; i++) out.error(`e${i}`);
    expect(out.end()).toBe(1);
    expect(io.stdout.text).toBe(
      [
        "scanning",
        "⚠ 5 warnings",
        "",
        "warn   w1",
        "warn   w2",
        "… 3 more (rerun: acme --full)",
        "",
        "error  e1",
        "error  e2",
        "… 2 more (rerun: acme --full)",
        "",
        "✖ 4 errors, 5 warnings",
        "",
      ].join("\n"),
    );
  });

  it.each(["text", "agent", "jsonl"])(
    "does not say `no problems` in a failed %s verdict",
    (format) => {
      const io = pipeIo();
      const out = createOut({ tool: "acme", command: "check", argv: ["--format", format], io });
      expect(out.end({ status: "failed", summary: "Port 3000 is live." })).toBe(1);
      expect(io.stdout.text).toContain("Port 3000 is live.");
      expect(io.stdout.text).not.toContain("no problems");
    },
  );
});

describe("createOut broken pipes", () => {
  const outUrl = new URL("../src/out.ts", import.meta.url).href;

  it("defers to a one-shot error listener", () => {
    const script = `
      import { createOut } from ${JSON.stringify(outUrl)};
      process.stdout.once("error", () => { process.exitCode = 42; });
      createOut({ tool: "acme", argv: [], render: () => ({ stdout: "ok" }) }).end();
      process.stdout.emit("error", Object.assign(new Error(), { code: "EPIPE" }));
    `;
    expect(spawnSync(process.execPath, ["--input-type=module", "-e", script]).status).toBe(42);
  });

  it.each(["stdout", "stderr", "progress"] as const)(
    "handles a closed pipe for %s",
    async (mode) => {
      const stream = mode === "stdout" ? "stdout" : "stderr";
      const script = `
      import { createOut } from ${JSON.stringify(outUrl)};
      let time = 0;
      const out = createOut({
        tool: "acme", argv: ["--format", "text"], io: { env: {}, now: () => time },
        stderrOnly: ${stream === "stderr"},
        render: () => ({ stdout: "answer" }),
      });
      process.stdin.once("end", () => {
        if (${mode === "progress"}) {
          const progress = out.progress("work");
          time = 6000;
          progress.update({ done: 1, total: 2 });
          progress.stop();
        } else out.end();
      });
      process.stdin.resume();
    `;
      const result = await new Promise<{ code: number | null; output: string }>(
        (resolve, reject) => {
          const child = spawn(process.execPath, ["--input-type=module", "-e", script], {
            stdio: ["pipe", "pipe", "pipe"],
          });
          let output = "";
          const other = stream === "stdout" ? child.stderr : child.stdout;
          other.setEncoding("utf8");
          other.on("data", (chunk: string) => {
            output += chunk;
          });
          // Release the writer only once the reader has closed.
          child[stream].once("close", () => child.stdin.end());
          child[stream].destroy();
          child.on("error", reject);
          child.on("close", (code) => resolve({ code, output }));
        },
      );
      expect(result.output).toBe("");
      expect(result.code).toBe(141);
    },
  );
});
