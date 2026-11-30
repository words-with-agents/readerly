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

#code
```ts [check.ts]
import { parseArgs } from "node:util";
import { createOut, failure, FailureError, readerFlags } from "readerly";
async function check(argv: string[]) {
  const out = createOut({ tool: "acme", command: "check", argv });
  let fix: boolean | undefined;
  try {
    fix = parseArgs({ args: readerFlags(argv).rest, allowPositionals: true,
      options: { fix: { type: "boolean" } } }).values.fix;
  } catch (error) {
    return out.fail(new FailureError(failure("usage", (error as Error).message)));
  }
  for (const finding of await scan()) out.diagnostic(finding);
  if (await out.confirm({
    name: "fix", flag: "--fix", value: fix, default: false,
    message: "Apply 2 safe fixes?", reason: "applies 2 safe fixes",
  })) await applyFixes();
  out.next("acme explain <code>", "explains one code");
  return out.end({ summary: "in 212 files (0.8s)" });
}
process.exitCode = await check(process.argv.slice(2));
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

#actions
```text
::error title=ACME001,file=src/app.ts,line=14,col=3::Route handler reads process.env at module scope
::error title=ACME004,file=src/db.ts,line=3,col=1::Top-level await in a server entry
::warning title=ACME010,file=vite.config.ts,line=8,col=5::Alias shadows a workspace package
```
::

## Run it live

The three outputs above are saved runs. This is `acme check` running readerly's source in your browser: six readers, a prompt that waits for your answer, and the reason readerly chose each format.

::readerly-demo
::

readerly has no dependencies, needs Node 22.12 or later, is ESM only, and is not a CLI framework.
