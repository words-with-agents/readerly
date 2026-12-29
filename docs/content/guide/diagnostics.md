---
title: Report diagnostics
description: Collect errors, warnings and info records with createOut, control the terminal row cap with maxRows, and set your own verdict.
navigation.order: 4
navigation.group: Build a command
icon: i-lucide-list-tree
---

A **diagnostic** is one finding your command reports, such as a lint error or warning. readerly collects diagnostics and prints the **verdict** (counts, optional summary and status) once at `out.end()`, or earlier before a [prompt](/guide/prompts). Only `jsonl` writes each record immediately.

## Add diagnostics

Call `out.error`, `out.warn` or `out.info` with a string or a record without `severity`. Call `out.diagnostic` when you already have a full `DiagnosticRecord`.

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

In `text`, rows sort errors, warnings, then infos. Each row pads severity to five characters, puts one space before `code`, and puts two spaces before `file:line:column` and `message`. Branches print `why:` and `fix:` always, and `see:` (`docs`) only under `--full`.

At a terminal (terminal blocks on this page appear in color there):

```sh
node lint.ts
```

```text [Output]
✖ 1 error, 1 warning, 1 info

error ACME001  src/app.ts:14:3  Route handler reads process.env at module scope
├▶ why: The value is fixed at build time
╰▶ fix: Read it inside the handler
warn  ACME010  vite.config.ts:8:5  Alias shadows a workspace package
info   Cache was cold
```

With `--full` at a terminal (`see:` appears):

```sh
node lint.ts --full
```

```text [Output]
✖ 1 error, 1 warning, 1 info

error ACME001  src/app.ts:14:3  Route handler reads process.env at module scope
├▶ why: The value is fixed at build time
├▶ fix: Read it inside the handler
╰▶ see: https://acme.dev/rules/ACME001
warn  ACME010  vite.config.ts:8:5  Alias shadows a workspace package
info   Cache was cold
```

As a coding agent:

```sh
CLAUDECODE=1 node lint.ts
```

<!-- prettier-ignore -->
```text [Output]
acme lint: failed. 1 error, 1 warning, 1 info.
error ACME001 src/app.ts:14:3 Route handler reads process.env at module scope. fix: Read it inside the handler
warn ACME010 vite.config.ts:8:5 Alias shadows a workspace package
info Cache was cold
```

## The record

| Field | Type | Meaning |
| --- | --- | --- |
| `severity` | `"error" \| "warn" \| "info"` | Required. Any `error` makes the default status `failed`. |
| `code` | `string` | Optional stable rule code, such as `ACME001`. |
| `message` | `string` | Required. One sentence about the finding. |
| `why`, `fix`, `docs` | `string` | Optional reason, fix and URL. |
| `file`, `line`, `column` | `string`, `number` | Optional start location. |
| `endLine`, `endColumn` | `number` | Optional end location. Among renderers, only [GitHub annotations](/guide/formats#github-actions) use them; JSON/JSONL keep them. |
| `sources` | `string[]` | Optional nostics source locations. |
| `data` | `unknown` | Optional extra data; kept in JSON/JSONL, omitted in `text` and `agent`. |

Severity labels are red (`error`), yellow (`warn`) and cyan (`info`); verdicts, headlines and branch labels are bold. Every glyph stays when color is off:

| Glyph | Color | Means |
| --- | --- | --- |
| `✖` | red | `failed` verdict or failure headline |
| `⚠` | yellow | Errors/warnings when status is not `failed`, or [`action_required`](/guide/failures#action_required) |
| `✔` | green | `ok` verdict with no errors or warnings (such as `✔ no problems`) |
| `├▶`, `╰▶` | dim | Branch under the row above (`╰▶` is last) |
| `… N more` | dim | Rows hidden by the row cap, with `--full` rerun |
| `next:` | none | Suggested command and reason |
| `?` | none | Prompt on stderr |
| `█`, `░` | none | Progress bar on stderr |

## The row cap

The **row cap** limits `text` at a `terminal` reader to `50` rows (`maxRows` changes it). CI, pipes and `--full` print every row; `agent` uses its [budget](/guide/agents#budget).

```ts [lint.ts]
import { createOut } from "readerly";

const out = createOut({ tool: "acme", command: "lint", argv: process.argv.slice(2), maxRows: 3 });
out.error({ code: "ACME001", message: "Route handler reads process.env at module scope", why: "The value is fixed at build time", fix: "Read it inside the handler", file: "src/app.ts", line: 14, column: 3 });
for (let i = 1; i <= 4; i++) out.warn({ code: "ACME010", message: "Alias shadows a workspace package", file: "packages/p" + i + "/vite.config.ts", line: 8, column: 5 });
out.info("Cache was cold");
process.exitCode = out.end();
```

```sh
node lint.ts
```

```text [Output]
✖ 1 error, 4 warnings, 1 info

error ACME001  src/app.ts:14:3  Route handler reads process.env at module scope
├▶ why: The value is fixed at build time
╰▶ fix: Read it inside the handler
warn  ACME010  packages/p1/vite.config.ts:8:5  Alias shadows a workspace package
warn  ACME010  packages/p2/vite.config.ts:8:5  Alias shadows a workspace package
… 3 more (rerun: acme lint --full)
```

## Set your own verdict

Counts omit zero severities and read `no problems` when none exist, except in a `failed` run, which leaves them out. Pass `summary` to `createOut`, or override it for one run with `out.end({ summary })`. Status defaults to `failed` when any error exists and `ok` otherwise, unless `out.end({ status })` sets it.

```ts [lint.ts]
import { createOut } from "readerly";

const out = createOut({ tool: "acme", command: "lint", argv: process.argv.slice(2) });
out.error("Unused export");
process.exitCode = out.end({ status: "ok", summary: "(errors tolerated)" });
```

Exit code `0`:

```sh
CLAUDECODE=1 node lint.ts
```

```text [Output]
acme lint: ok. 1 error (errors tolerated).
error Unused export
```

In `text`, this prints `⚠` instead of `✖` because only `failed` shows `✖`.

## Next

- [Stop with a failure and an exit code](/guide/failures), report fatal errors
- [Coding agents](/guide/agents), how the agent budget trims long lists
- [Formats](/guide/formats#github-actions), GitHub Actions annotations
