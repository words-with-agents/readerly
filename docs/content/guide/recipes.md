---
title: Recipes
description: Recipes for readerly with cac, Markdown answers through @comark/ansi, progress for long steps, nostics diagnostics and consola.
navigation.order: 11
icon: i-lucide-chef-hat
---

Four things a command built on readerly often needs, each in a few lines.

## cac

cac matches the command for you, so `createOut` gets `argv` without the command's name. This ran with cac 7.1.1:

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

`cli.parse` drops the first two items, as it does with `process.argv`, hence `"node", "acme"`. `{ run: false }` lets `runMatchedCommand()` return the exit code. Reader flags work before or after the command name, and an unknown option leaves through the `catch` as a usage failure, exit code 2.

## Markdown answers

Some commands answer with a page, not findings: an `explain` command or a help topic. readerly doesn't render Markdown. Render it with [@comark/ansi](https://www.npmjs.com/package/@comark/ansi) when the format is `text`, and hand everyone else the Markdown as is:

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
```

A coding agent gets the verdict line, the Markdown unchanged, then the `next:` lines, under its [budget](/guide/agents#budget). The agent format prints the answer in place of diagnostics, but the verdict still counts them. `json` adds the page as `answer`; `jsonl` sends an `answer` record before `result`. `out.write()` keeps one answer, so a second call replaces the first.

## Progress

`out.progress(label)` shows that a long step is alive, on stderr only:

```ts [check.ts]
const scan = out.progress("Scanning files");
for (const [index, file] of files.entries()) {
  await lint(file);
  scan.update({ done: index + 1, total: files.length });
}
scan.stop();
```

Nothing prints for the first 2 seconds, so a short step shows nothing. After that, a person at a terminal gets one line rewritten in place:

```text
Scanning files  ████████░░░░░░░░░░░░░░░░░░░░░░  25%  ~8s left
```

CI and pipes get a plain line every 5 seconds, such as `Scanning files: 80 of 400 files, 20%, ~8s left`. Coding agents, `json`, `jsonl` and `--quiet` get nothing, and `update` and `stop` do nothing there, so you call them the same way for every reader. With `doneBytes` and `totalBytes`, the share follows bytes. `createProgress` from `readerly/progress` is the same line without `createOut`; see [API](/guide/api#readerlyprogress).

## nostics

[nostics](https://www.npmjs.com/package/nostics) defines diagnostic codes with a `why`, a `fix` and a docs link. `nosticsReporter(out)` from `readerly/nostics` turns each one it reports into a [`DiagnosticRecord`](/guide/diagnostics#the-record). It matches nostics by shape, so readerly doesn't depend on it.

```ts [diagnostics.ts]
import { defineDiagnostics } from "nostics";
import { nosticsReporter } from "readerly/nostics";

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
```

A coding agent gets:

```text
acme build: failed. 1 error.
error ACME_E001 src/app.ts:12:3 module "left-pad" failed to load. fix: run "npm install left-pad"
```

The call's `method` sets the severity: `error` is `error`, `log` is `info`, `warn` or none is `warn`. [API](/guide/api#readerlynostics) has `fromNostics` and the field mapping.

### A logger that prints the level

A tool that keeps its own logger, such as Nuxt's kit reporter on consola, can format each diagnostic for the reader with `nosticsFormatter` and leave the level to the logger:

```ts [reporter.ts]
import { consola } from "consola";
import { colorEnabled, createStyle } from "readerly/color";
import { detect } from "readerly/detect";
import { nosticsFormatter, type DiagnosticLike, type NosticsMethod } from "readerly/nostics";

const detection = detect();
const style = createStyle(colorEnabled({ env: process.env, isTTY: detection.stdout.isTTY }));
const format = nosticsFormatter(detection, style);

const reporter = (diagnostic: DiagnosticLike, options?: { method?: NosticsMethod }) => {
  const method = options?.method ?? "warn";
  consola[method](format(diagnostic, { method }));
};
```

For Nuxt's `NUXT_B4013`, a coding agent gets one line:

```text
NUXT_B4013 A `auth` middleware already exists at `middleware/auth.ts`. fix: Set `override: true` to replace it.
```

A diagnostic with a docs URL ends its line with `docs: <url>`, so the agent can read more without a rerun.

On GitHub Actions the same text tree a person sees is followed by a workflow command:

```text
NUXT_B4013  A `auth` middleware already exists at `middleware/auth.ts`.
╰▶ fix: Set `override: true` to replace it.
::warning title=NUXT_B4013::A `auth` middleware already exists at `middleware/auth.ts`.
```

consola's fancy reporter still adds its badge and strips backticks, so an agent behind it doesn't see the line as printed here. The [consola reporter](#consola-and-nuxt) fixes that.

## consola and Nuxt

consola prints through its fancy reporter unless it runs in CI or a test. `consolaReporter` from `readerly/consola` prints plain lines for a coding agent and GitHub Actions, and hands everyone else to the reporter you pass as `fallback`:

```ts [logger.ts]
import { consola } from "consola";
import { consolaReporter } from "readerly/consola";

consola.setReporters([consolaReporter({ fallback: consola.options.reporters[0] })]);
```

Nuxt's unscoped `useLogger()` uses the consola singleton. Replacing its reporters doesn't update scoped loggers already created with `useLogger("nuxt")`; install the reporter before creating scoped loggers or set it on each existing instance you control.

This changes how consola prints a diagnostic, not how Nuxt formats it. With only this reporter installed, Nuxt Kit 4.7.0's built-in `NUXT_B4013` reaches a coding agent as:

```text
warn [NUXT_B4013] A `auth` middleware already exists at `middleware/auth.ts`.
╰▶ fix: Set `override: true` to replace it.
```

For diagnostics you own, use `nosticsFormatter` in your diagnostic reporter as shown above, then send the result to consola. The same diagnostic would then reach a coding agent as:

```text
warn NUXT_B4013 A `auth` middleware already exists at `middleware/auth.ts`. fix: Set `override: true` to replace it.
```

On GitHub Actions, consola prepends `warn` and keeps the formatter's one `::warning` command. A person at a terminal still sees consola's fancy output.
