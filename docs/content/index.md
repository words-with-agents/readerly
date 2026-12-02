---
title: readerly
description: Reader-aware output for CLIs. One command prints for a person, a coding agent, CI, a pipe or a JSON parser, each in the form that reader needs.
layout: home
seo.title: readerly · One output, shaped for each reader
---

::readerly-hero
# One output, shaped for each reader

A command reports its findings once. readerly works out who runs it and prints color and prompts for a person, short lines for a coding agent, annotations for CI, and JSON for a program.

:::code-group{sync="pm"}
```text [Agent] icon=pm:agent
Add readerly to this CLI, following https://readerly.loadsheet.dev/guide/installation.
```

```sh [pnpm] icon=pm:pnpm
pnpm add readerly
```

```sh [npm] icon=pm:npm
npm install readerly
```

```sh [yarn] icon=pm:yarn
yarn add readerly
```

```sh [bun] icon=pm:bun
bun add readerly
```
:::

#code
```ts
import { parseArgs } from "node:util";
import { createOut } from "readerly";

const argv = process.argv.slice(2);
const out = createOut({
  tool: "acme",
  command: "check",
  argv,
  summary: () => "in 212 files (0.8s)",
});

out.error({
  code: "ACME001",
  message: "Route handler reads process.env at module scope",
  file: "src/app.ts",
  line: 14,
  column: 3,
  why: "The value is fixed at build time",
  fix: "Read it inside the handler",
});
out.error({
  code: "ACME004",
  message: "Top-level await in a server entry",
  file: "src/db.ts",
  line: 3,
  column: 1,
  fix: "Move the call into the plugin setup",
});
out.warn({
  code: "ACME010",
  message: "Alias shadows a workspace package",
  file: "vite.config.ts",
  line: 8,
  column: 5,
});

try {
  // With no answer supplied, a person gets a prompt; an agent gets a --fix suggestion.
  const fix = await out.confirm({
    name: "fix",
    flag: "--fix",
    value: parseArgs({ args: argv, strict: false }).values.fix,
    default: false,
    message: "Apply 2 safe fixes?",
    reason: "applies 2 safe fixes",
  });
  if (fix) await applyFixes(); // your own code
  out.next("acme explain <code>", "explains one code");
  process.exitCode = out.end();
} catch (error) {
  process.exitCode = out.fail(error);
}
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
::

## Run it live

The three outputs above are saved runs. This is `acme check` running readerly's source in your browser: six readers, a prompt that waits for your answer, and the reason readerly chose each format.

::readerly-demo
::

readerly has no dependencies, needs Node 22.12 or later, is ESM only, and is not a CLI framework.
