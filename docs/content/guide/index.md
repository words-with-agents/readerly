---
title: Introduction
description: Report CLI findings once with createOut and let readerly format output for a terminal, a coding agent, CI, a pipe or JSON.
navigation.order: 1
navigation.group: Get started
icon: i-lucide-book-open
---

readerly detects who runs your CLI and formats output for that **reader** (`terminal`, `agent`, `ci` or `pipe`). A **coding agent** is a tool such as Claude Code, Codex or Gemini CLI that runs shell commands. [`createOut`](/guide/api) checks the environment and terminal streams for the reader, then uses `argv` to resolve the **format** (`text`, `agent`, `json` or `jsonl`).

[Set up Node and ESM](/guide/installation#before-you-start), then install readerly.

```sh
npm install readerly
```

```ts [check.ts]
import { createOut } from "readerly";

const out = createOut({ tool: "acme", command: "check", argv: process.argv.slice(2) });
out.error({ code: "ACME001", message: "Route handler reads process.env at module scope", file: "src/app.ts", line: 14 });
process.exitCode = out.end();
```

At a terminal (shown in color there):

```sh
node check.ts
```

```text [Output]
✖ 1 error

error ACME001  src/app.ts:14  Route handler reads process.env at module scope
```

As a coding agent:

```sh
CLAUDECODE=1 node check.ts
```

```text [Output]
acme check: failed. 1 error.
error ACME001 src/app.ts:14 Route handler reads process.env at module scope
```

| Reader or flag | Format | Output |
| --- | --- | --- |
| `terminal` | `text` | Colored findings on stdout; prompts, progress and failures on stderr |
| `agent` | `agent` | Verdict on line 1, compact rows and failures on stdout under an 8,000-character budget |
| `ci` | `text` | Plain findings on stdout, plus annotations on stderr in [GitHub Actions](/guide/formats#github-actions) |
| `pipe` | `text` | Plain findings on stdout and failures on stderr, no prompts |
| `--json` / `--format json` | `json` | One JSON document on stdout, also on failure |
| `--format jsonl` | `jsonl` | One JSON object per line on stdout as entries happen |

## When to use something else

- You need argument parsing: readerly strips its own flags and leaves the rest to your parser.
- You need CommonJS or Node before 22.12: readerly is ESM only on Node 22.12 or later.
- You only log through consola: use the [consola integration](/guide/recipes#consola) instead of `createOut`.

## Next

- [Quick start](/guide/installation), run one command for three readers
- [Wire the reader flags](/guide/flags), pass `readerFlags` to `parseArgs`
- [API](/guide/api), every `createOut` option and method
