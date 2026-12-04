---
title: Testing your CLI
description: Test one readerly command as a person at a terminal, a coding agent, GitHub Actions and --format json, with a fake Io and one golden file per reader.
navigation.order: 10
icon: i-lucide-flask-conical
---

A readerly command prints something different for each reader, so one test per reader catches a change that only an agent or only CI would see. `createOut` takes an `Io` with the environment, the three streams and a clock, and reads nothing else from `process`, so a test needs no real terminal.

readerly tests itself this way in [`test/golden.test.ts`](https://github.com/words-with-agents/readerly/blob/main/test/golden.test.ts), with the `acme check` command from [`test/golden/check.ts`](https://github.com/words-with-agents/readerly/blob/main/test/golden/check.ts).

## Make the command testable

Give the command a second parameter and spread it into `createOut`. In production you call `check(argv)`, and both fields fall back to the real process:

```ts [src/check.ts]
import { createOut, type OutOptions } from "readerly";

export async function check(argv: string[], options: Pick<OutOptions, "io" | "detection"> = {}) {
  const out = createOut({ tool: "acme", command: "check", version: "1.2.0", argv, ...options });
  // The scan, the confirm and the next lines.
  return out.end();
}
```

## A fake Io

| Field | What it controls |
| --- | --- |
| `env` | Detection, color and `<TOOL>_FORMAT`. It replaces `process.env` completely. |
| `stdout` | Where the report goes. `isTTY` decides `terminal` or `pipe`. |
| `stderr` | Prompts, progress, annotations and `--verbose`. A prompt needs `isTTY: true`. |
| `stdin` | Where prompt answers come from. A prompt needs `isTTY: true`. |
| `now` | The clock for progress. A clock stuck at `0` keeps progress silent. |

This helper keeps everything the command writes. On a TTY it answers each prompt with the next string from `answers`, and ends stdin when they run out, so the prompt takes its default:

```ts [test/check.test.ts]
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
```

Prompts start with `? ` on stderr, and `setImmediate` answers after the prompt is on screen, as a person would.

## One test per reader

Each test sets only the variables that reader would have:

```ts [test/check.test.ts]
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

`golden(name)` reads a file next to the test. `NO_COLOR: "1"` keeps escape codes out of the terminal golden; to test color, set `FORCE_COLOR: "1"` and keep a second golden. For `--format json`, parse stdout and match `schema`, `status` and `summary`.

To test one reader without building its environment, pass `detection` too. It replaces `detect()`, so `AI_AGENT` in `env` no longer makes the reader an agent; `env` still decides `<TOOL>_FORMAT` and color.

## Golden files

Keep one file per reader and stream, named after both: `terminal.stdout.txt`, `agent.stdout.txt`, `actions.stderr.txt`, `json.stdout.json`. Compare them with `toBe`, never a loose match, so a changed space or glyph fails the test. Write each file once from a run you read line by line, then commit it. readerly's own are in [`test/golden/`](https://github.com/words-with-agents/readerly/tree/main/test/golden).

To test the order of writes, such as findings before a prompt, keep every chunk in one array tagged with its stream. For the reader and profile each environment gets, see [`test/reader-matrix.test.ts`](https://github.com/words-with-agents/readerly/blob/main/test/reader-matrix.test.ts).
