---
title: Troubleshooting
description: Fix common readerly problems including missing custom renderers, leaked agent env vars, skipped prompts, ignored flags and missing annotations.
navigation.order: 18
navigation.group: Reference
icon: i-lucide-life-buoy
---

Common readerly errors and unexpected output.

## `Error: No renderer for format grep.`

The `formats` option lists `"grep"` without a `renderers` entry, and this run picked `grep`. `createOut` throws only when that format is picked.

Pass the renderer in `createOut` ([Add your own format](/guide/custom-format)).

```ts
const out = createOut({ tool: "acme", command: "check", argv, formats: ["grep"], renderers: { grep } });
```

## A person gets coding agent output at a terminal

The shell inherited a strong marker (`CLAUDECODE=1`) from a coding agent or its tmux session.

```ts [detect.ts]
import { detect } from "readerly/detect";

console.log(JSON.stringify(detect(), null, 2));
```

At a terminal (all three streams are TTYs):

```sh
CLAUDECODE=1 node detect.ts
```

```json [Output]
{
  "reader": "agent",
  "reason": "marker:CLAUDECODE",
  "agent": {
    "id": "claude-code",
    "strength": "strong"
  },
  "stdout": {
    "isTTY": true,
    "columns": 80
  },
  "stderr": {
    "isTTY": true
  },
  "stdin": {
    "isTTY": true
  }
}
```

Pass `--format text` for one run, or clear detection for the shell.

```sh
export AI_AGENT=0
```

## No prompt appears at a terminal and exit code is 2

Either `stdin` or `stderr` is not a TTY, so `profile.interactive` stays `false` even when `stdout` is a TTY.

```ts [deploy.ts]
import { parseArgs } from "node:util";
import { createOut, readerFlags } from "readerly";

const argv = process.argv.slice(2);
const out = createOut({ tool: "acme", command: "deploy", argv });
try {
  const { values } = parseArgs({ args: readerFlags(argv).rest, options: { prod: { type: "boolean" }, account: { type: "string" }, region: { type: "string" } } });
  const account = await out.ask({
    name: "account",
    message: "Account",
    flag: "--account",
    env: "ACME_ACCOUNT",
    choices: ["personal", "team"],
    value: values.account,
  });
  const region = await out.ask({ name: "region", message: "Region", flag: "--region", default: "eu", value: values.region });

  out.write("Deployed " + account + " to " + region + ".");
  process.exitCode = out.end();
} catch (error) {
  process.exitCode = out.fail(error);
}
```

At a terminal, lines 5 to 8 show in color.

```sh
node deploy.ts --prod --verbose < /dev/null
```

```text [Output]
format: text (detected terminal (stdout.isTTY))
color: true (stdout is a TTY)
interactive: false (stdin is not a TTY)
budget: Infinity (no budget for terminal on text)
✖ --account is required.
├▶ fix: Pass it with --account, ACME_ACCOUNT, --input '{"account": …}'.
├▶ missing: --account (ACME_ACCOUNT), one of personal, team
╰▶ rerun: acme deploy --prod --account <account>
```

Reconnect stdin to the terminal, or pass the answer directly.

```sh
node deploy.ts --prod --account team
```

## A reader flag is ignored

The `readerFlags` scan stops at `--`. Any mistyped flag such as `--jsno` stays in `rest` for your parser.

Move reader flags before `--` and check spelling on [Wire the reader flags](/guide/flags).

```sh
acme lint --json -- --extra
```

## `ACME_FORMAT` has no effect

An unknown format falls through to detection even with `--verbose`, which only notes it on stderr. Passing `--format` or `--json` also overrides it.

```ts [check.ts]
import { createOut } from "readerly";

const out = createOut({ tool: "acme", command: "check", argv: process.argv.slice(2) });
out.error({ code: "ACME001", message: "Route handler reads process.env at module scope", file: "src/app.ts", line: 14 });
process.exitCode = out.end();
```

With stdout, stderr and stdin redirected, stderr explains the fallback.

```sh
ACME_FORMAT=yaml node check.ts --verbose
```

<!-- prettier-ignore -->
```text [Output]
format: text (ACME_FORMAT=yaml ignored, not one of text, agent, json, jsonl; detected pipe (stdout not a TTY))
color: false (stdout is not a TTY)
interactive: false (reader is pipe)
budget: Infinity (no budget for pipe on text)
```

Set `ACME_FORMAT` to `text`, `agent`, `json`, `jsonl` or a format in `formats`.

```sh
ACME_FORMAT=json node check.ts
```

## No annotations on GitHub Actions

Either `GITHUB_ACTIONS` is unset or falsy, `CI` is falsy (`0`, `false`, `no`, `off`), a strong or declared agent beat CI, or format is not `text`.

This run also redirects stdout, stderr and stdin.

```sh
CI=false GITHUB_ACTIONS=true node detect.ts
```

```json [Output]
{
  "reader": "pipe",
  "reason": "stdout not a TTY",
  "stdout": {
    "isTTY": false
  },
  "stderr": {
    "isTTY": false
  },
  "stdin": {
    "isTTY": false
  }
}
```

Unset `CI=false` and agent markers, and keep format `text`.

```sh
env -u AI_AGENT -u CLAUDECODE CI=true GITHUB_ACTIONS=true node check.ts
```
