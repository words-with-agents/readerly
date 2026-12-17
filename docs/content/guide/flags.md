---
title: Wire the reader flags
description: Strip readerly's reader flags before parsing your own CLI options, check color precedence, and inspect decisions with --verbose.
navigation.order: 3
navigation.group: Build a command
icon: i-lucide-flag
---

**Reader flags** are the flags every readerly command accepts. Strip them with `readerFlags(argv).rest` before calling your parser. Pass only the command's arguments to `createOut` (not `process.argv` or the subcommand name), so reruns never repeat the command.

## Wire `parseArgs`

Turn parse errors into a `usage` failure so `--json` still prints JSON and exits `2`.

```ts [cli.ts]
import { parseArgs } from "node:util";
import { createOut, failure, FailureError, readerFlags } from "readerly";

const argv = process.argv.slice(2);
const out = createOut({ tool: "acme", command: "check", argv });
try {
  const args = readerFlags(argv).rest;
  const { values } = parseArgs({ args, options: { fix: { type: "boolean" } }, allowPositionals: true });
  out.log(values.fix ? "Applied 2 fixes." : "Checked 212 files.");
  process.exitCode = out.end();
} catch (error) {
  process.exitCode = out.fail(new FailureError(failure("usage", (error as Error).message)));
}
```

A clean run exits `0`; unknown options exit `2`.

```sh
node cli.ts
```

```text [Output]
Checked 212 files.
✔ no problems
```

```sh
node cli.ts --json --fx
```

<!-- prettier-ignore -->
```json [Output]
{
  "schema": "acme.check/v1",
  "status": "failed",
  "error": {
    "message": "Unknown option '--fx'. To specify a positional argument starting with a '-', place it at the end of the command after '--', as in '-- \"--fx\""
  }
}
```

```sh
CLAUDECODE=1 node cli.ts --fx
```

<!-- prettier-ignore -->
```text [Output]
acme check: failed. Unknown option '--fx'. To specify a positional argument starting with a '-', place it at the end of the command after '--', as in '-- "--fx".
```

## Flags and `<TOOL>_FORMAT`

A **profile** holds resolved format, color, interactivity and budget.

| Flag or env | Effect |
| --- | --- |
| `--format <name>` | Picks `text`, `agent`, `json`, `jsonl` or a [custom format](/guide/custom-format); wins over `--json`. |
| `--json` | Same as `--format json`. |
| `<TOOL>_FORMAT` | Env fallback (`vite-doctor` reads `VITE_DOCTOR_FORMAT`). |
| `--full` | Removes the [agent budget](/guide/agents#budget) and [row cap](/guide/diagnostics#the-row-cap); adds `why:`/`docs:` in `agent` and `see:` in `text`. |
| `--max-chars <n>` | Sets agent budget to positive integer `n`; `--full` wins. |
| `--color`, `--no-color` | Sets color in `text` and custom formats; last wins. |
| `--no-input`, `--non-interactive` | Disables prompts; defaults apply and required prompts fail with [`action_required`](/guide/failures#action_required). |
| `--yes`, `-y` | Confirms `out.confirm` when nothing else answered, except [`requireExact`](/guide/prompts#confirm-and-requireexact). |
| `--verbose` | Prints profile reasons and `out.debug()` on stderr, except in [`stderrOnly`](/guide/api#createout) JSON/JSONL. |
| `--quiet` | Drops `out.log()`, info rows and progress in `text` only (`jsonl` still emits logs and info records). |
| `--input <json\|@file\|@->` | Passes answers as JSON, file or stdin ([Ask for input](/guide/prompts#input-as-json)). |

Flags `--verbose` and `--quiet` cancel (last wins). Both `-v` and `-q` stay in `rest`.

## How the scan stops

Valued flags accept `--format json` or `--format=json`. They take the next argument unless it starts with `--` (so `--format -y` reads `-y`), leaving a missing value `""`. Scanning stops at `--` and keeps `--` plus later arguments in `rest`. Rerun lines use `rest`, omitting reader flags unless adding `--full` or `--format json`.

```ts [flags.ts]
import { readerFlags } from "readerly/profile";

console.log(JSON.stringify(readerFlags(["check", "--json", "src", "--fix", "--max-chars", "10"]), null, 2));
// { json: true, maxChars: "10", rest: ["check", "src", "--fix"], full: false, … }
```

```sh
node flags.ts
```

```json [Output]
{
  "json": true,
  "full": false,
  "noInput": false,
  "yes": false,
  "verbose": false,
  "quiet": false,
  "rest": [
    "check",
    "src",
    "--fix"
  ],
  "maxChars": "10"
}
```

## Bad reader flags and `--verbose`

A bad `--format` or `--max-chars` does not throw from `createOut`. It stores the first usage failure (`--format` before `--max-chars`) and resolves the format without rejected flags, using remaining flags and detection. Prompts throw it before asking; `out.end()` and `out.fail()` report it and return `2`.

```ts [check.ts]
import { createOut } from "readerly";

const out = createOut({ tool: "acme", command: "check", argv: process.argv.slice(2) });
out.error({ code: "ACME001", message: "Route handler reads process.env at module scope", file: "src/app.ts", line: 14 });
process.exitCode = out.end();
```

Here the failure goes to stderr (exit `2`):

```sh
node check.ts --format yaml
```

```text [Output]
✖ --format yaml is not a format. Use one of: text, agent, json, jsonl.
╰▶ fix: Pass --format with one of: text, agent, json, jsonl.
```

With `--verbose`, stderr shows `profile.why` once on first output (after its stdout), `out.debug()` or active text progress, except in [`stderrOnly`](/guide/api#createout) JSON or JSONL.

```sh
AI_AGENT=claude-code node check.ts --verbose
```

```text [Output]
format: agent (detected agent (AI_AGENT))
color: false (format agent)
interactive: false (reader is agent)
budget: 8000 (format agent)
```

## Color

Formats `agent`, `json` and `jsonl` never emit color, even with `--color`. For `text` and custom formats, the first signal sets `out.profile.color` ([`readerly/color`](/guide/helpers#readerlycolor)).

| Order | Signal | `why` |
| --- | --- | --- |
| 1 | `--color` or `--no-color` | `--color` / `--no-color` |
| 2 | `FORCE_COLOR` (`0`/`false` off; any other value, including `""`, on) | `FORCE_COLOR=<value>` |
| 3 | `NO_COLOR` (any non-empty value turns color off) | `NO_COLOR` |
| 4 | `stdout` is not a TTY (also off on stderr) | `stdout is not a TTY` |
| 5 | `TERM=dumb` (off) | `TERM=dumb` |
| 6 | Otherwise color is on | `stdout is a TTY` |

## Quiet output

With `--quiet`, `info` rows hide while the verdict counts them.

```ts [lint.ts]
import { createOut } from "readerly";

const out = createOut({ tool: "acme", command: "lint", argv: process.argv.slice(2) });
out.error({
  code: "ACME001",
  message: "Route handler reads process.env at module scope",
  why: "The value is fixed at build time",
  fix: "Read it inside the handler",
  docs: "https://acme.dev/rules/ACME001",
  file: "src/app.ts",
  line: 14,
  column: 3,
});
out.warn({ code: "ACME010", message: "Alias shadows a workspace package", file: "vite.config.ts", line: 8, column: 5 });
out.info("Cache was cold");
process.exitCode = out.end();
```

```sh
node lint.ts --quiet
```

```text [Output]
✖ 1 error, 1 warning, 1 info

error ACME001  src/app.ts:14:3  Route handler reads process.env at module scope
├▶ why: The value is fixed at build time
╰▶ fix: Read it inside the handler
warn  ACME010  vite.config.ts:8:5  Alias shadows a workspace package
```

## Next

- [Report diagnostics](/guide/diagnostics), add findings
- [Use with other libraries](/guide/recipes#cac), wire `cac`
- [Detection and profile](/guide/detect), `readerFlags` and `resolveProfile`
