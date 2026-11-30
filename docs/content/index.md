---
title: readerly
description: Reader-aware output for CLIs. One command prints for a person, a coding agent, CI, a pipe or a JSON parser, each in the form that reader needs.
layout: home
seo.title: readerly · One output, shaped for each reader
---

::readerly-hero
# One output, shaped for each reader

A command reports its findings once. readerly works out who runs it and prints color and prompts for a person, short lines for a coding agent, annotations for CI, and JSON for a program.

```sh pm
pnpm add readerly
```
::

## Write it once

```ts [check.ts]
import { parseArgs } from "node:util";
import { createOut, readerFlags } from "readerly";

export async function check(argv: string[]): Promise<number> {
  const out = createOut<{ files: number; durationMs: number }>({
    tool: "acme",
    command: "check",
    argv,
    summary: (result) =>
      result.files === undefined
        ? undefined
        : `in ${result.files} files (${((result.durationMs ?? 0) / 1000).toFixed(1)}s)`,
  });
  const { values } = parseArgs({
    args: readerFlags(argv).rest,
    options: { fix: { type: "boolean" } },
    allowPositionals: true,
  });
  for (const finding of await scan()) out.diagnostic(finding);
  out.set({ files: 212, durationMs: 840 });
  if (
    await out.confirm({
      name: "fix",
      flag: "--fix",
      value: values.fix,
      default: false,
      message: "Apply 2 safe fixes?",
      reason: "applies 2 safe fixes",
    })
  )
    await applyFixes();
  out.next("acme explain <code>", "explains one code");
  return out.end();
}
```

## Person and agent output

::readerly-compare
#person
```text
$ acme check
✖ 2 errors, 1 warning in 212 files (0.8s)

error ACME001  src/app.ts:14:3  Route handler reads process.env at module scope
├▶ why: The value is fixed at build time
╰▶ fix: Read it inside the handler
error ACME004  src/db.ts:3:1  Top-level await in a server entry
╰▶ fix: Move the call into the plugin setup
warn  ACME010  vite.config.ts:8:5  Alias shadows a workspace package
? Apply 2 safe fixes? (y/N) n

next: acme explain <code>   (explains one code)
```

#agent
```text
$ acme check
acme check: failed. 2 errors, 1 warning in 212 files (0.8s).
error ACME001 src/app.ts:14:3 Route handler reads process.env at module scope. fix: Read it inside the handler
error ACME004 src/db.ts:3:1 Top-level await in a server entry. fix: Move the call into the plugin setup
warn ACME010 vite.config.ts:8:5 Alias shadows a workspace package
next: acme check --fix   (applies 2 safe fixes)
next: acme explain <code>   (explains one code)
```
::

- **A person at a terminal** gets color, a tree with the why and fix each finding provides, and a prompt they can answer.
- **A coding agent** gets the verdict on line 1, one line per finding with its fix when it has one, no escape codes, and a character budget. The prompt it can't answer becomes a `next:` line with the flag that answers it.

## Run it as each reader

This is `acme check`, running readerly's source in your browser. Pick a reader to see the same findings change shape.

::readerly-demo
::

readerly has no dependencies, needs Node 22.12 or later, is ESM only, and is not a CLI framework.
