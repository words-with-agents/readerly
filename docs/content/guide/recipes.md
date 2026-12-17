---
title: Use with other libraries
description: Wire readerly with cac, @comark/ansi Markdown answers, progress bars, nostics diagnostics and consola loggers.
navigation.order: 9
navigation.group: Go further
icon: i-lucide-chef-hat
---

Wire readerly into `cac`, `@comark/ansi`, `out.progress`, `nostics` and `consola`.

## cac

```sh
pnpm add cac
```

Strip reader flags before `cli.parse`, keeping `"node", "acme"` because `cac` drops the first two items. Pass `{ run: false }` so `runMatchedCommand()` returns the exit code. Splice `"check"` out of `argv` before `createOut`. Reader flags work before or after the command name.

```ts [acme.ts]
import { cac } from "cac";
import { createOut, failure, FailureError, readerFlags } from "readerly";

async function check(argv: string[], paths: string[], options: { fix: boolean }) {
  const out = createOut({ tool: "acme", command: "check", argv });
  out.info(`checked ${paths.join(", ") || "."}${options.fix ? " with fixes" : ""}`);
  return out.end();
}

const argv = process.argv.slice(2);
const cli = cac("acme");
cli
  .command("check [...paths]", "Check files")
  .option("--fix", "Apply the safe fixes")
  .action((paths: string[], options: { fix: boolean }) =>
    check(argv.toSpliced(argv.indexOf("check"), 1), paths, options),
  );
cli.parse(["node", "acme", ...readerFlags(argv).rest], { run: false });
try {
  process.exitCode = await cli.runMatchedCommand();
} catch (error) {
  const out = createOut({ tool: "acme", command: cli.matchedCommandName, argv });
  process.exitCode = out.fail(new FailureError(failure("usage", (error as Error).message)));
}
```

```sh
CLAUDECODE=1 node acme.ts check src --fix
```

```text [Output]
acme check: ok. 1 info.
info checked src with fixes
```

An unknown option becomes a `usage` failure on stderr (exit code `2`):

```sh
node acme.ts check --watch
```

```text [Output]
✖ Unknown option `--watch`
```

## Markdown answers

readerly does not render Markdown. Install `@comark/ansi`, render only when `out.profile.format === "text"`, and pass raw Markdown to `out.write()` otherwise.

```sh
pnpm add @comark/ansi
```

```ts [explain.ts]
import { renderAnsi } from "@comark/ansi";
import { createOut, readerFlags } from "readerly";

export async function explain(argv: string[]): Promise<number> {
  const out = createOut({ tool: "acme", command: "explain", argv });
  const [code] = readerFlags(argv).rest;
  const page = await pageFor(code); // your Markdown
  out.write(out.profile.format === "text" ? await renderAnsi(page, { colors: out.profile.color }) : page);
  out.next("acme check", "finds every ACME001");
  return out.end();
}

async function pageFor(code: string): Promise<string> {
  return [
    "# " + code,
    "",
    "Read `process.env` inside the handler, not at module scope.",
    "",
    "- At module scope the value is fixed at build time.",
    "- Inside the handler it is read on every request.",
  ].join("\n");
}
```

```ts [main.ts]
import { explain } from "./explain.ts";

process.exitCode = await explain(process.argv.slice(2));
```

At a terminal, the verdict, heading and inline code print in color; backticks drop and bullets appear:

```sh
node main.ts ACME001
```

```text [Output]
✔ no problems

# ACME001

Read process.env inside the handler, not at module scope.

• At module scope the value is fixed at build time.
• Inside the handler it is read on every request.

next: acme check   (finds every ACME001)
```

A coding agent gets the Markdown unchanged under its [budget](/guide/agents#budget):

```sh
CLAUDECODE=1 node main.ts ACME001
```

```text [Output]
acme explain: ok. no problems.
# ACME001

Read `process.env` inside the handler, not at module scope.

- At module scope the value is fixed at build time.
- Inside the handler it is read on every request.
next: acme check   (finds every ACME001)
```

With `--json`, the document carries the raw Markdown in `answer`.

## Progress

`out.progress(label)` stays silent for 2 seconds. A TTY stderr shows a bar cleared by `stop()`. Otherwise updates print plain lines at most once every 5 seconds. Only non-quiet `text` shows progress (`agent`, `json`, `jsonl` and `--quiet` do nothing). Pass `doneBytes` and `totalBytes` to track bytes.

```ts [check.ts]
import { setTimeout as sleep } from "node:timers/promises";
import { createOut } from "readerly";

const out = createOut({ tool: "acme", command: "check", argv: process.argv.slice(2) });
const files = Array.from({ length: 14 }, (_, i) => "src/file-" + i + ".ts");
const lint = (file: string) => sleep(500);

const scan = out.progress("Scanning files");
for (const [index, file] of files.entries()) {
  await lint(file);
  scan.update({ done: index + 1, total: files.length });
}
scan.stop();
out.info("Checked " + files.length + " files");
process.exitCode = out.end();
```

With stdout, stderr and stdin redirected (piping stdout alone leaves stderr on the terminal), stderr prints these lines (timing varies):

```sh
node check.ts
```

```text [Output]
Scanning files: 3 of 14 files, 21%, ~8s left
Scanning files: 14 of 14 files, 100%
```

## nostics

```sh
pnpm add nostics
```

Pass `nosticsReporter(out)` in `reporters` (see [nostics and consola](/guide/integrations#readerlynostics)):

```ts [diagnostics.ts]
import { createOut } from "readerly";
import { defineDiagnostics } from "nostics";
import { nosticsReporter } from "readerly/nostics";

const out = createOut({ tool: "acme", command: "build", argv: process.argv.slice(2) });
const diagnostics = defineDiagnostics({
  docsBase: "https://acme.dev/errors",
  codes: {
    ACME_E001: {
      why: (p: { name: string }) => `module "${p.name}" failed to load`,
      fix: (p: { name: string }) => `run "npm install ${p.name}"`,
    },
  },
  reporters: [nosticsReporter(out)],
});

diagnostics.ACME_E001({ name: "left-pad", sources: ["src/app.ts:12:3"] }, { method: "error" });
process.exitCode = out.end();
```

```sh
CLAUDECODE=1 node diagnostics.ts
```

```text [Output]
acme build: failed. 1 error.
error ACME_E001 src/app.ts:12:3 module "left-pad" failed to load. fix: run "npm install left-pad"
```

## consola

```sh
pnpm add consola nostics
```

Pair `consolaReporter` with `nosticsFormatter` when your logger prints the level itself. Terminals keep `fallback`, while agents and GitHub Actions get plain lines with backticks kept.

```ts [logger.ts]
import { consola } from "consola";
import { defineDiagnostics } from "nostics";
import { consolaReporter } from "readerly/consola";
import { detect } from "readerly/detect";
import { nosticsFormatter, type DiagnosticLike } from "readerly/nostics";

consola.setReporters([consolaReporter({ fallback: consola.options.reporters[0] })]);

const reporter = (d: DiagnosticLike) => consola.warn(nosticsFormatter(detect())(d));
const diagnostics = defineDiagnostics({
  codes: {
    NUXT_B4013: {
      why: (p: { name: string; foundPath: string }) => "A `" + p.name + "` middleware already exists at `" + p.foundPath + "`.",
      fix: "Set `override: true` to replace it.",
      docs: false,
    },
  },
  reporters: [reporter],
});
diagnostics.NUXT_B4013({ name: "auth", foundPath: "middleware/auth.ts" });
consola.withTag("nuxt").info("ready in", 12, "ms");
```

As an agent, stdout gets `info nuxt ready in 12 ms` and stderr prints:

```sh
CLAUDECODE=1 node logger.ts
```

<!-- prettier-ignore -->
```text [Output]
warn NUXT_B4013 A `auth` middleware already exists at `middleware/auth.ts`. fix: Set `override: true` to replace it.
```

On GitHub Actions, stderr keeps the one `::warning` command:

```sh
CI=true GITHUB_ACTIONS=true node logger.ts
```

```text [Output]
warn NUXT_B4013  A `auth` middleware already exists at `middleware/auth.ts`.
╰▶ fix: Set `override: true` to replace it.
::warning title=NUXT_B4013::A `auth` middleware already exists at `middleware/auth.ts`.
```

## Next

- [nostics and consola](/guide/integrations), `readerly/nostics` and `readerly/consola` reference
- [Helpers](/guide/helpers#readerlyprogress), `createProgress` options
- [Wire the reader flags](/guide/flags), `readerFlags` with `parseArgs`
