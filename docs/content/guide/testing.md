---
title: Test each reader
description: Test a readerly CLI as a terminal, coding agent, GitHub Actions and JSON using a fake Io and golden files.
navigation.order: 7
navigation.group: Go further
icon: i-lucide-flask-conical
---

A **fake `Io`** replaces `process.env`, stdin, stdout, stderr and the clock so tests need no real terminal. A **golden file** stores the exact expected output for one reader and stream so any changed space or glyph fails the test.

## Accept `io` and `detection`

Add an optional `Pick<OutOptions, "io" | "detection">` parameter and spread it into `createOut`. Missing fields fall back to the real process.

```ts [src/check.ts]
import { createOut, type DiagnosticRecord, type OutOptions } from "readerly";

export const findings: (DiagnosticRecord & { fixable: boolean })[] = [
  {
    severity: "error",
    code: "ACME001",
    message: "Route handler reads process.env at module scope",
    why: "The value is fixed at build time",
    fix: "Read it inside the handler",
    file: "src/app.ts",
    line: 14,
    column: 3,
    fixable: true,
  },
  {
    severity: "error",
    code: "ACME004",
    message: "Top-level await in a server entry",
    fix: "Move the call into the plugin setup",
    file: "src/db.ts",
    line: 3,
    column: 1,
    fixable: true,
  },
  {
    severity: "warn",
    code: "ACME010",
    message: "Alias shadows a workspace package",
    file: "vite.config.ts",
    line: 8,
    column: 5,
    fixable: false,
  },
];

export async function check(argv: string[], options: Pick<OutOptions, "io" | "detection"> = {}): Promise<number> {
  const out = createOut<{ files: number; durationMs: number }>({
    tool: "acme",
    command: "check",
    version: "1.2.0",
    argv,
    ...options,
    summary: (result) =>
      result.files === undefined
        ? undefined
        : `in ${result.files} files (${((result.durationMs ?? 0) / 1000).toFixed(1)}s)`,
  });
  const scan = out.progress("Scanning files");
  scan.update({ done: 212, total: 212 });
  scan.stop();

  for (const { fixable: _, ...f } of findings) out.diagnostic(f);
  out.set({ files: 212, durationMs: 840 });

  const fixable = findings.filter((f) => f.fixable).length;
  const fix =
    fixable > 0 &&
    (await out.confirm({
      name: "fix",
      flag: "--fix",
      default: false,
      message: `Apply ${fixable} safe fixes?`,
      reason: `applies ${fixable} safe fixes`,
    }));
  if (fix) out.log(`Applied ${fixable} fixes.`);
  out.next("acme explain <code>", "explains one code");
  return out.end();
}
```

## A fake Io

`Io.env` replaces `process.env` completely. `stdout.isTTY` selects `terminal` or `pipe`. Prompts require `isTTY: true` on `stdin` and `stderr`, keep typed-ahead lines for the next prompt, and take their default if `stdin` ends. `now: () => 0` keeps `progress.update()` silent. `createProgress` still arms a real 2-second timer that prints the latest update (or the label without one) if `stop()` is not called in time.

```ts [test/check.test.ts]
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { check } from "../src/check.ts";

const golden = (name: string) => readFileSync(new URL("./golden/" + name, import.meta.url), "utf8");

import { PassThrough } from "node:stream";
import type { Env, Io } from "readerly";

function fakeIo(env: Env, tty: boolean, answers: string[] = []) {
  let stdout = "";
  let stderr = "";
  const stdin = Object.assign(new PassThrough(), { isTTY: tty });
  const io: Io = {
    env,
    stdout: { isTTY: tty, columns: 120, write: (chunk: string) => (stdout += chunk) },
    stderr: {
      isTTY: tty,
      write(chunk: string) {
        stderr += chunk;
        if (!chunk.startsWith("? ")) return;
        const answer = answers.shift();
        setImmediate(() => (answer === undefined ? stdin.end() : stdin.write(`${answer}\n`)));
      },
    },
    stdin,
    now: () => 0,
  };
  return { io, stdout: () => stdout, stderr: () => stderr };
}

it("prints findings, then asks, at a terminal", async () => {
  const run = fakeIo({ TERM: "xterm-256color", NO_COLOR: "1" }, true, ["n"]);
  expect(await check([], { io: run.io })).toBe(1);
  expect(run.stdout()).toBe(golden("terminal.stdout.txt"));
  expect(run.stderr()).toBe("? Apply 2 safe fixes? (y/N) ");
});

it("gives a coding agent the compact report", async () => {
  const run = fakeIo({ AI_AGENT: "claude-code" }, false);
  expect(await check([], { io: run.io })).toBe(1);
  expect(run.stdout()).toBe(golden("agent.stdout.txt"));
  expect(run.stderr()).toBe("");
});

it("annotates files on GitHub Actions", async () => {
  const run = fakeIo({ CI: "true", GITHUB_ACTIONS: "true" }, false);
  expect(await check([], { io: run.io })).toBe(1);
  expect(run.stderr()).toBe(golden("actions.stderr.txt"));
});
```

`setImmediate` sends each answer after `? ` reaches stderr. Use `NO_COLOR: "1"` for plain terminal goldens, `FORCE_COLOR: "1"` for a colored golden, and `JSON.parse` to assert `schema`, `status` and `summary` for `--format json`. Passing `detection` skips `detect()`, so `AI_AGENT` in `env` does not trigger agent detection, while `env` still sets `<TOOL>_FORMAT` and color.

## Check that it worked

Install Vitest with `pnpm add -D vitest`. Copy `terminal.stdout.txt`, `agent.stdout.txt` and `actions.stderr.txt` from [readerly's golden files](https://github.com/words-with-agents/readerly/tree/main/test/golden) into `test/golden/`, preserving final newlines. Run Vitest (times vary; a terminal shows color):

```sh
npx vitest run
```

```text [Output]

 RUN  v5.1.1 /home/you/my-cli

 ✓ test/check.test.ts (3 tests) 8ms

 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  16:00:57
   Duration  144ms (transform 46%, import 31%, tests 15%, worker 9%)

```

## Next

- [Ask for input](/guide/prompts), how questions resolve across readers
- [Detection and profile](/guide/detect), build a `Detection` object directly
- [API](/guide/api), `Io`, `Writer` and `StdinLike` types
