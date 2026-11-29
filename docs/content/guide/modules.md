---
title: Modules
description: The layers under createOut, from reader detection to prompts and progress, each importable on its own subpath.
icon: i-lucide-boxes
navigation.order: 8
---

`readerly` exports everything below. Each subpath loads only its own layer.

## readerly/out

```ts
import { createOut } from "readerly/out";
```

`createOut`, the console a command writes to. See [Output](/guide/output).

## readerly/detect

```ts
import { detect } from "readerly/detect";

const { reader, reason } = detect(); // "agent", "AI_AGENT"
```

Who reads the output, and the signal that decided it. It also exports `ciName` and the `harnesses` registry. See [Readers](/readers).

## readerly/profile

```ts
import { resolveProfile } from "readerly/profile";

const profile = resolveProfile({ tool: "acme", argv: process.argv.slice(2) });
```

The format, color, prompts and budget for a run, with `why` for each. `readerFlags` scans `argv` for the [reader flags](/guide/flags), and `formatEnvName("acme")` gives `ACME_FORMAT`.

## readerly/color

```ts
import { colorEnabled, createStyle } from "readerly/color";

const style = createStyle(colorEnabled({ env: process.env, isTTY: process.stdout.isTTY }));
console.log(style("red", "failed"));
```

Whether to color, from `--color`, `FORCE_COLOR`, `NO_COLOR` and the TTY, and a `styleText` that returns plain text when color is off.

## readerly/budget

```ts
import { DEFAULT_REPORT_BUDGET, planBudget } from "readerly/budget";
```

Plans which groups and rows of a report fit a character budget, errors first. `DEFAULT_REPORT_BUDGET` is 8000.

## readerly/github

```ts
import { githubAnnotations } from "readerly/github";

process.stderr.write(githubAnnotations(diagnostics));
```

GitHub Actions workflow commands for the errors and warnings that have a file, at most 10 of each by default.

## readerly/progress

```ts
import { createProgress } from "readerly/progress";

const bar = createProgress("Scanning files");
```

A progress line on stderr for a step that takes over two seconds. See [Progress](/guide/progress).

## readerly/prompt

```ts
import { ask, canPrompt, confirm, readInput } from "readerly/prompt";
```

Answers from a flag, `--input`, a variable, a prompt or the default, else an `action_required` failure. See [Prompts and input](/guide/prompts).

## readerly/envelope

```ts
import { actionRequired, failure, FailureError, toFailure } from "readerly/envelope";
```

Failures with a kind, a status and an exit code. See [Failures](/guide/failures).

## readerly/tree

```ts
import { tree } from "readerly/tree";

tree("✖ Account is required.", [["fix", "Pass --account."], ["rerun", "acme deploy --account <account>"]]);
```

A headline and its `├▶` and `╰▶` branches, as the terminal prints a diagnostic.

## readerly/nostics

```ts
import { fromNostics, nosticsReporter } from "readerly/nostics";

const report = nosticsReporter(out);
```

Turns [nostics](https://www.npmjs.com/package/nostics) diagnostics into readerly's, without depending on nostics. `nosticsReporter(out)` sends each one to `out`.
