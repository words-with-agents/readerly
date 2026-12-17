---
title: Coding agents
description: "How the agent format keeps output compact: verdict on line 1, the 8,000-character budget, what survives truncation, hidden footers and --full."
navigation.order: 11
navigation.group: Concepts
icon: i-lucide-bot
---

A coding agent gets plain text on stdout with the verdict on line 1, no prompts, and an 8,000-character **budget**. Omitted lines collapse into a **`hidden:` footer**.

## What an agent gets

Line 1 prints `<tool> <command>: <status>. <counts>.` (omitting `<command>` when absent), with no color, `✖` or trees. Each diagnostic is one line (`severity CODE file:line:column message`, plus `. fix: …` if set); line breaks inside messages, `why`, `fix` and logs collapse to one space. Both `why:` and `docs:` print only under `--full`. Failures print to stdout too ([Ask for input](/guide/prompts) covers skipped prompts).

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
CLAUDECODE=1 node lint.ts
```

<!-- prettier-ignore -->
```text [Output]
acme lint: failed. 1 error, 1 warning, 1 info.
error ACME001 src/app.ts:14:3 Route handler reads process.env at module scope. fix: Read it inside the handler
warn ACME010 vite.config.ts:8:5 Alias shadows a workspace package
info Cache was cold
```

With `--full`, `why:` and `docs:` appear without a budget.

```sh
CLAUDECODE=1 node lint.ts --full
```

<!-- prettier-ignore -->
```text [Output]
acme lint: failed. 1 error, 1 warning, 1 info.
error ACME001 src/app.ts:14:3 Route handler reads process.env at module scope. why: The value is fixed at build time. fix: Read it inside the handler. docs: https://acme.dev/rules/ACME001
warn ACME010 vite.config.ts:8:5 Alias shadows a workspace package
info Cache was cold
```

## Budget

The default `DEFAULT_REPORT_BUDGET` is `8000` characters. Only `agent` enforces `profile.budget`. Terminal `text` has a separate [row cap](/guide/diagnostics#the-row-cap).

| Case | `profile.budget` | `profile.why.budget` |
| --- | --- | --- |
| `--full` | `Infinity` | `--full` |
| `--max-chars <n>` | `n` | `--max-chars` |
| format `agent` | `8000` | `format agent` |
| agent reader on `text` | `8000` | `agent reader on text` |
| anything else | `Infinity` | `no budget for <reader> on <format>` |

## What survives a cut

Whole lines stay or drop; no line is sliced. Priority order is line 1 (verdict), `next:` lines (tier 0), then errors, warnings, infos and logs. No warning enters while an error is hidden, and rows per severity group by `code` round-robin. Output prints errors, warnings, infos, logs, then `next:`. An [answer](/guide/installation) replaces diagnostics and logs.

## The `hidden:` footer

The first line over budget stops planning. The last line lists hidden kinds in order: `error`, `warn`, `info`, `log`, `lines` (for `out.write()` answers; singular `1 line`), and `next` (`N next`), with `--full` and `--format json` reruns. Below their combined size, the verdict and footer still print.

## `--max-chars` and `--full`

Passing `--max-chars <n>` requires a positive integer or exits `2` (`usage`). The `--full` flag overrides valid limits only.

```ts [lint.ts]
import { createOut } from "readerly";

const out = createOut({ tool: "acme", command: "lint", argv: process.argv.slice(2) });
for (let i = 1; i <= 3; i++) {
  out.error({ code: "ACME001", message: "Route handler reads process.env at module scope", file: "src/routes/r" + i + ".ts", line: 14, column: 3, fix: "Read it inside the handler" });
}
for (let i = 1; i <= 120; i++) {
  out.warn({ code: "ACME010", message: "Alias shadows a workspace package", file: "packages/pkg-" + i + "/vite.config.ts", line: 8, column: 5 });
}
out.next("acme lint --fix", "applies 3 safe fixes");
process.exitCode = out.end();
```

```sh
CLAUDECODE=1 node lint.ts --max-chars 600
```

<!-- prettier-ignore -->
```text [Output]
acme lint: failed. 3 errors, 120 warnings.
error ACME001 src/routes/r1.ts:14:3 Route handler reads process.env at module scope. fix: Read it inside the handler
error ACME001 src/routes/r2.ts:14:3 Route handler reads process.env at module scope. fix: Read it inside the handler
error ACME001 src/routes/r3.ts:14:3 Route handler reads process.env at module scope. fix: Read it inside the handler
next: acme lint --fix   (applies 3 safe fixes)
hidden: 120 warn. rerun: acme lint --full, or acme lint --format json
```

On a tight failure budget, verdict, `missing:` and `rerun:` stay even past `--max-chars`. Over budget, `fix:` drops with `hidden: fix. rerun: <command> --full`.

## Related

- [Helpers](/guide/helpers#readerlybudget), `planBudget`
- [Readers](/guide/readers), agent detection
- [Wire the reader flags](/guide/flags), `--full` and `--max-chars`
