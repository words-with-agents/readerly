---
title: Get started
description: Install readerly, wrap one command with createOut, wire readerFlags into node:util parseArgs, and run it as a person, a coding agent and JSON.
navigation.order: 1
icon: i-lucide-download
---

Install `readerly`, wrap one command with `createOut`, and pass the remaining flags to your argument parser.

```sh pm
pnpm add readerly
```

Requires Node 22.12 or later. readerly is ESM only and has no dependencies.

::callout{title="Ask your coding agent to add it"}
```text
Add readerly to this CLI, following https://readerly.loadsheet.dev/guide/installation.
Wrap each command with createOut, report findings with out.diagnostic, and return out.end() as the exit code.
Run one command as yourself and once with --format json, and check both outputs.
```
::

## First command

`createOut` reads the flags, environment and TTY, renders once at `out.end()`, and returns the exit code. Your parser reads `--fix`, as [Wire your argument parser](#wire-your-argument-parser) shows, and passes it in.

```ts [check.ts]
import { createOut } from "readerly";

// argv holds the command's arguments; fix is what your parser read for --fix, undefined when it was not passed.
export async function check(argv: string[], fix?: boolean): Promise<number> {
  const out = createOut<{ files: number; durationMs: number }>({
    tool: "acme",
    command: "check",
    argv,
    summary: (r) =>
      r.files === undefined ? undefined : `in ${r.files} files (${((r.durationMs ?? 0) / 1000).toFixed(1)}s)`,
  });
  for (const finding of await scan()) out.diagnostic(finding);
  out.set({ files: 212, durationMs: 840 });
  const apply = await out.confirm({
    name: "fix",
    flag: "--fix",
    value: fix,
    default: false,
    message: "Apply 2 safe fixes?",
    reason: "applies 2 safe fixes",
  });
  if (apply) await applyFixes();
  out.next("acme explain <code>", "explains one code");
  return out.end();
}
```

## Run it twice

A person at a terminal gets the findings on stdout, then the prompt on stderr. After pressing Enter, `next:` follows:

```text
✖ 2 errors, 1 warning in 212 files (0.8s)

error ACME001  src/app.ts:14:3  Route handler reads process.env at module scope
├▶ why: The value is fixed at build time
╰▶ fix: Read it inside the handler
error ACME004  src/db.ts:3:1  Top-level await in a server entry
╰▶ fix: Move the call into the plugin setup
warn  ACME010  vite.config.ts:8:5  Alias shadows a workspace package
? Apply 2 safe fixes? (y/N) 

next: acme explain <code>   (explains one code)
```

Run it with `AI_AGENT=claude-code acme check`. A coding agent gets the verdict on line 1, one line per finding, no prompt, and a `next:` line for the skipped `--fix` flag:

```text
acme check: failed. 2 errors, 1 warning in 212 files (0.8s).
…
next: acme check --fix   (applies 2 safe fixes)
```

See [Coding agents](/guide/agents) for the full agent output.

Run `acme check --format json` for a machine-readable document on stdout:

```json
{
  "schema": "acme.check/v1",
  "status": "failed",
  "summary": { "error": 2, "warn": 1, "info": 0 },
  "diagnostics": [ /* 3 records */ ],
  "result": { "files": 212, "durationMs": 840 },
  "next": [
    { "command": "acme check --fix", "reason": "applies 2 safe fixes" }
  ]
}
```

Every run exits `1` because the run has errors. See [Formats](/guide/formats) for the full JSON document and JSONL stream.

## Wire your argument parser

`readerFlags(argv).rest` strips the [shared flags](/guide/flags) so your parser never sees them, and keeps `--` so an argument after it stays a positional. A parse error, such as an unknown option, becomes a usage failure, so a program running `acme check --json --fiz` still gets a JSON document and exit code 2.

```ts [cli.ts]
import { parseArgs } from "node:util";
import { createOut, failure, FailureError, readerFlags } from "readerly";
import { check } from "./check.ts";

export async function run(argv: string[]): Promise<number> {
  let fix: boolean | undefined;
  try {
    ({ values: { fix } } = parseArgs({
      args: readerFlags(argv).rest,
      options: { fix: { type: "boolean" } },
      allowPositionals: true,
    }));
  } catch (error) {
    const out = createOut({ tool: "acme", command: "check", argv });
    return out.fail(new FailureError(failure("usage", (error as Error).message)));
  }
  return check(argv, fix);
}
```

Declare `--fix` without a default, so `fix` stays `undefined` when it is absent and a person still gets the prompt. Pass the command's own arguments to `createOut`, not the full `process.argv`. readerly builds rerun commands from `tool`, `command` and `rest`: passing `argv: ["check", "src"]` prints `acme check check src --fix` instead of `acme check src --fix`. For `cac`, see [Recipes](/guide/recipes#cac).
