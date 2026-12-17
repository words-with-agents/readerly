---
title: Quick start
description: Install readerly, write count.ts with createOut, and run it as a person at a terminal, a coding agent and a JSON consumer.
navigation.order: 2
navigation.group: Get started
icon: i-lucide-download
---

Install `readerly`, write one command and inspect its output for three readers.

> [!NOTE]
> **Agent prompt:** Add readerly to this CLI following `https://readerly.wordswithagents.com`, wrap commands with `createOut`, return `out.end()`, and verify terminal, agent and `--json` outputs.

## Before you start

- Node 22.12 or later (no runtime dependencies) and `"type": "module"` in `package.json` (ESM only).
- Running `node count.ts` without a flag needs Node 22.18 or later; pass `--experimental-strip-types` on Node 22.12 to 22.17.

## Your first command

### 1. Install

::code-group

```sh [pnpm] icon=pm:pnpm
pnpm add readerly
```

```sh [npm] icon=pm:npm
npm install readerly
```

::

### 2. Write `count.ts`

Pass your **tool** (`acme`) and **command** (`count`) to `createOut`. `out.write()` sets an **answer** (text your command formats itself). `out.next()` adds a **next step** (`next:`), and `out.end()` renders once and returns the exit code.

```ts [count.ts]
import { createOut } from "readerly";

const out = createOut({ tool: "acme", command: "count", argv: process.argv.slice(2) });
out.set({ files: 212, lines: 18340 });
out.write("212 files, 18340 lines");
out.warn({ code: "ACME010", message: "3 files have no newline at the end", file: "src/app.ts", fix: "Run acme fmt" });
out.next("acme fmt", "adds the newlines");
process.exitCode = out.end();
```

### 3. Run it as three readers

At a terminal (lines 1, 3 and 4 appear in color there):

```sh
node count.ts
```

```text [Output]
⚠ 1 warning

warn  ACME010  src/app.ts  3 files have no newline at the end
╰▶ fix: Run acme fmt

212 files, 18340 lines

next: acme fmt   (adds the newlines)
```

> [!NOTE]
> Inside a coding agent's shell, `node count.ts` prints the agent output below. Pass `--format text` (`CLAUDECODE=1 node count.ts --format text`) to inspect the terminal layout.

As a coding agent:

```sh
CLAUDECODE=1 node count.ts
```

```text [Output]
acme count: ok. 1 warning.
212 files, 18340 lines
next: acme fmt   (adds the newlines)
```

The agent sees `212 files, 18340 lines` instead of `ACME010` because `out.write()` replaces diagnostics and logs in `agent` format. The verdict still counts the warning.

For a program that wants JSON:

```sh
node count.ts --json
```

```json [Output]
{
  "schema": "acme.count/v1",
  "status": "ok",
  "summary": {
    "error": 0,
    "warn": 1,
    "info": 0
  },
  "diagnostics": [
    {
      "severity": "warn",
      "code": "ACME010",
      "message": "3 files have no newline at the end",
      "file": "src/app.ts",
      "fix": "Run acme fmt"
    }
  ],
  "result": {
    "files": 212,
    "lines": 18340
  },
  "next": [
    {
      "command": "acme fmt",
      "reason": "adds the newlines"
    }
  ],
  "answer": "212 files, 18340 lines"
}
```

## Next

- [Wire the reader flags](/guide/flags), pass `readerFlags(argv).rest` into `parseArgs`
- [Report diagnostics](/guide/diagnostics), report errors, warnings and your own verdict
- [Readers](/guide/readers), how readerly detects each reader
