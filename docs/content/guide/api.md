---
title: API
description: "Reference for every readerly entry point: createOut with its options and methods, custom renderers, the lower-level functions by subpath, and the shared types."
navigation.order: 12
icon: i-lucide-code
---

Most commands need only `createOut`. The subpaths export the parts it is built from, for tools that keep their own output code.

| Import | Exports |
| --- | --- |
| `readerly` | Everything below, plus `processIo`, `countsText`, `verdictWord`, `withFlag` and every type |
| `readerly/out` | `createOut`, `OutOptions`, `Out`, `Verdict`, `DiagnosticInput`, `ConfirmQuestion`, `AskQuestion` |
| `readerly/detect` | `detect`, `DetectInput`, `ciName`, `harnesses`, `HarnessRow`, `Marker` |
| `readerly/profile` | `resolveProfile`, `ProfileInput`, `formatEnvName`, `readerFlags` |
| `readerly/color` | `colorDecision`, `colorEnabled`, `createStyle`, `ColorInput` |
| `readerly/budget` | `DEFAULT_REPORT_BUDGET`, `planBudget`, `planGroups`, `shownGroups`, `hiddenCounts`, `hasHidden` and their types |
| `readerly/github` | `githubAnnotations` |
| `readerly/progress` | `createProgress`, `ProgressOptions` |
| `readerly/prompt` | `canPrompt`, `ask`, `confirm`, `readInput`, `PromptSpec`, `AskSpec`, `ConfirmSpec` |
| `readerly/envelope` | `failure`, `actionRequired`, `FailureError`, `toFailure`, `exitCodes`, `FailureExtra` |
| `readerly/tree` | `tree` |
| `readerly/nostics` | `fromNostics`, `nosticsReporter`, `nosticsFormatter`, `DiagnosticLike`, `NosticsMethod` |
| `readerly/consola` | `consolaReporter`, `consolaCollector`, `ConsolaReporterOptions`, `ConsolaCollectorOptions`, `ConsolaCollector`, `ConsolaReporterLike`, `ConsolaLogLike`, `ConsolaStream` |

The built-in renderers are not exported. Reach them through `createOut`.

## createOut

```ts
function createOut<Result extends object = object>(options: OutOptions<Result>): Out<Result>
```

Resolves the profile from `argv`, `io` and detection, collects entries, and renders them once through the renderer for the picked format. `Result` types `out.set()` and `run.result`. It throws `No renderer for format <name>.` when the format has no renderer. A bad `--format` or `--max-chars` doesn't throw; see [Failures and exit codes](/guide/failures#bad-reader-flags).

| Option | Type | Default | What it does |
| --- | --- | --- | --- |
| `tool` | `string` | required | The tool's name, as in the verdict, the rerun command, the schema and `<TOOL>_FORMAT`. |
| `command` | `string` | | The subcommand, such as `check`. |
| `version` | `string` | | Goes in jsonl's `version` record as `tool@version`. |
| `schema` | `string` | `` `${tool}.${command ?? "run"}/v1` `` | The json and jsonl schema name. |
| `argv` | `readonly string[]` | | The arguments after the command. readerly reads the [reader flags](/guide/flags) and keeps the rest for reruns. |
| `formats` | `readonly string[]` | | Formats the tool accepts beyond the built-in four. |
| `renderers` | `Partial<Record<string, Renderer<Result>>>` | | Replaces the renderer of each format named. |
| `render` | `Renderer<Result>["render"]` | | Replaces every format's rendering. Wins over `renderers`. |
| `summary` | `(result: Partial<Result>, counts: Counts) => string \| undefined` | | Words after the counts on the verdict line, such as `in 212 files (0.8s)`. |
| `maxRows` | `number` | `50` | Rows `text` shows at a terminal before it hides the rest. |
| `stderrOnly` | `boolean` | `false` | Routes readerly output to stderr and leaves stdout to the tool, such as a raw JSONL exporter. Suppresses verbose output in `json` and `jsonl`. The format, color and budget still follow the reader. |
| `io` | `Partial<Io>` | `processIo()` | The env, streams, stdin and clock. Missing fields come from the process. |
| `detection` | `Detection` | `detect()` | Detection to use instead of detecting from `io`. |

| Member | What it does |
| --- | --- |
| `readonly profile: Profile` | The resolved [profile](#readerlyprofile). |
| `log(text: string): void` | A line for people. `text` streams it to stdout, `jsonl` writes a `log` record, `agent` budgets it, `json` drops it, `--quiet` hides it in `text`. |
| `debug(text: string): void` | A line on stderr, only with `--verbose`, except in `stderrOnly` JSON and JSONL. |
| `error`, `warn`, `info(d: string \| DiagnosticInput): void` | Adds a [diagnostic](/guide/diagnostics) of that severity. `DiagnosticInput` is a record without `severity`. |
| `diagnostic(d: DiagnosticRecord): void` | Adds a record with its own `severity`. |
| `set(fields: Partial<Result>): void` | Merges `fields` into the result with `Object.assign`. |
| `next(command: string, reason?: string): void` | Suggests a command to run next. |
| `progress(label: string): Progress` | Progress on stderr in `text`, unless `--quiet`. A no-op in other formats. See [Recipes](/guide/recipes#progress). |
| `confirm(question: ConfirmQuestion): Promise<boolean>` | Resolves a yes or no. See [Prompts and input](/guide/prompts). |
| `ask(question: AskQuestion): Promise<string>` | Resolves a string value. |
| `write(answer: string): void` | Sets an answer the tool rendered itself. A second call replaces it. |
| `fail(error: unknown): number` | Renders the failure and returns its exit code. |
| `end(verdict?: { status?: Status; summary?: string }): number` | Renders the run and returns its exit code: 0 ok, 1 failed, 2 action_required. `summary` replaces the option for this run. |

Call `end` or `fail` once. A second call throws `out.end or out.fail was already called.`

## Renderers

A renderer turns what the command collected into the strings for one format. [Formats](/guide/formats#your-own-format) shows a custom one. `renderers` replaces the formats you name and keeps the built-in ones for the rest; `render` replaces every format with one function that reads `ctx.profile.format`.

```ts [types.ts]
interface Chunk {
  stdout?: string;
  stderr?: string;
}

interface Renderer<Result extends object = object> {
  entry?(entry: Entry, run: RunState<Result>, ctx: RenderContext): Chunk | undefined;
  render(run: RunState<Result>, ctx: RenderContext): Chunk;
}
```

`entry` runs once per entry as you add it, for output that streams: `text` prints logs this way and `jsonl` each record. Return `undefined` to print nothing yet. `render` runs at the end and before prompts, and returns everything else. A renderer returns strings and never writes; readerly writes the chunk's `stdout`, then its `stderr`. Renderers are synchronous and pure, so you can test one with a `RunState` built by hand.

`RunState` is what the command collected:

| Field | What it holds |
| --- | --- |
| `tool`, `command`, `version`, `schema` | From `createOut`. |
| `rerun` | The invocation without reader flags, shell-quoted, such as `acme check src 'my dir'`. |
| `entries` | Diagnostics, logs and next steps, in the order you added them. |
| `counts` | `{ error, warn, info }` across every diagnostic. |
| `result` | What `out.set()` merged, as `Partial<Result>`. |
| `status`, `summary` | The verdict's status and the words after the counts. |
| `failure` | Set by `out.fail()` and by a bad reader flag. |
| `answer` | What `out.write()` set. |
| `part` | `whole`, `head` or `tail`. |
| `before` | The counts, status and summary the last part showed. |

`RenderContext` holds `profile`, a `style` function that colors only when `profile.color` is on, and `maxRows`: the option for a terminal reader on `text`, `Infinity` in CI, pipes and with `--full`.

A command that never prompts gets one `render` with `part: "whole"`. A prompt changes that, because findings print above the question:

1. Before the first prompt, `render` gets `part: "head"` with everything so far.
2. Before each later prompt that has something new, and at `out.end()`, it gets `part: "tail"`. `entries` holds only what came since the last part; `counts` still covers every diagnostic.
3. `before` holds what the last part showed, so a tail can repeat the verdict only when it changed.

A renderer for one document, such as `json`, never sees a head, because prompts only run on `text`. [`test/golden-tools.test.ts`](https://github.com/words-with-agents/readerly/blob/main/test/golden-tools.test.ts) runs two real tools' output through custom renderers.

## readerly/detect

```ts
function detect(input?: DetectInput): Detection
function ciName(env: Env): string | undefined
const harnesses: readonly HarnessRow[]
```

`detect` works out the reader and why. It is synchronous and writes nothing. `DetectInput` takes `env`, `stdout`, `stderr` and `stdin` (each `{ isTTY }`, `stdout` also `columns`), and `agent: boolean` to skip agent detection; each missing field comes from the real process. `detect({ env: { AI_AGENT: "claude-code" } })` with no TTYs returns reader `agent`, reason `AI_AGENT` and agent `{ id: "claude-code", raw: "claude-code", strength: "declared" }`. See [Readers](/guide/readers).

`ciName` gives the CI provider the env names, such as `github-actions`, `generic` for a bare `CI`, or `undefined` outside CI and when `CI` is `0`, `false`, `no` or `off`.

`harnesses` is the registry `detect` reads. Each `HarnessRow` has an `id`, and `strong` and `weak` markers: a bare name means the variable is set and not falsy, a `[name, value]` tuple means it equals the value. Strong markers are set only while a model runs the command; weak ones count only off a TTY and outside CI. The row type is in [`src/detect.ts`](https://github.com/words-with-agents/readerly/blob/main/src/detect.ts).

## readerly/profile

```ts
function resolveProfile(input: ProfileInput): Profile
function formatEnvName(tool: string): string
function readerFlags(argv: readonly string[]): ReaderFlags
```

`resolveProfile` turns flags, env and detection into a `Profile`, and throws a usage `FailureError` on a bad `--format` or `--max-chars`. `createOut` calls it for you. `formatEnvName("vite-doctor")` is `VITE_DOCTOR_FORMAT`. `readerFlags` scans `argv` without throwing; see [Shared flags](/guide/flags#how-the-scan-works).

| `Profile` field | Set by |
| --- | --- |
| `format` | `--format`, `--json`, `<TOOL>_FORMAT`, then detection |
| `color` | `--color`, `--no-color`, then the [color rule](/guide/flags#color); always `false` in `agent`, `json` and `jsonl` |
| `interactive` | `true` only for the `terminal` reader on `text`, without `--no-input`, with stdin and stderr on a TTY |
| `budget` | `--full` (`Infinity`), `--max-chars`, then 8,000 for the `agent` format or an agent reading `text`; `Infinity` otherwise |
| `full` | `--full` |
| `yes` | `--yes`, `-y` |
| `verbosity` | `verbose`, `quiet` or `normal` |
| `annotations` | `"github"` for the `ci` reader on GitHub Actions with `text`; not set otherwise |
| `detection` | The `Detection` from `detect()`, or the one you passed |
| `why` | One reason each for `format`, `color`, `interactive` and `budget`, as `--verbose` prints them |

## readerly/color

```ts
function colorDecision(input: { flag?: boolean; env: Env; isTTY: boolean }): { enabled: boolean; why: string }
function colorEnabled(input: ColorInput): boolean
function createStyle(enabled: boolean): Style
```

`colorDecision` applies the [color rule](/guide/flags#color) and names the signal that decided, the same string `--verbose` prints. `colorEnabled` returns only the boolean.

```ts [color.ts]
import { colorDecision, createStyle } from "readerly/color";

colorDecision({ env: { FORCE_COLOR: "0" }, isTTY: true });
// { enabled: false, why: "FORCE_COLOR=0" }

const style = createStyle(out.profile.color);
style(["bold", "red"], "error");
```

`createStyle(true)` always emits escapes, since readerly has already decided: the same names and bytes as `styleText` from `node:util` on Node 24.21, written without importing any Node module, so it also works in a browser bundle. It takes style names such as `red` and `dim`, so the terminal's theme picks the real color. `createStyle(false)` returns text unchanged.

## readerly/budget

```ts
const DEFAULT_REPORT_BUDGET = 8000;
function planBudget(fixed: number, groups: readonly BudgetGroup[], maxChars: number): BudgetUnit[]
function planGroups<Group extends BudgetGroup>(fixed: number, groups: readonly Group[], maxChars: number): PlannedGroup<Group>[]
function shownGroups(groups: readonly BudgetGroup[], units: readonly BudgetUnit[]): GroupShown[]
function hiddenCounts(groups: readonly BudgetGroup[], shown: readonly GroupShown[]): BudgetHidden
function hasHidden(hidden: BudgetHidden): boolean
```

`planBudget` is the planner the `agent` renderer uses, without any text. You give it sizes in characters, and it returns the units that fit in `maxChars` after `fixed`, what the head and footer cost. `planGroups` runs the same plan and returns each group, in input order, with what fits of it, which is what the `agent` renderer reads. [Coding agents](/guide/agents#budget) explains the order it keeps lines in.

```ts [plan.ts]
import { hasHidden, hiddenCounts, planBudget, shownGroups, type BudgetGroup } from "readerly/budget";

const groups: BudgetGroup[] = [
  { tier: 1, header: 40, rows: [60, 60, 60], detail: 120 },
  { tier: 2, header: 40, rows: [50, 50], detail: 80 },
];
const shown = shownGroups(groups, planBudget(20, groups, 300));
const hidden = hiddenCounts(groups, shown);
console.log(JSON.stringify(shown));
console.log(JSON.stringify(hidden), hasHidden(hidden));
```

Each `BudgetGroup` is one group of rows, such as every finding of one code. `tier` orders groups, lower first; `header` is the group's heading at its longest, `rows` the size of each row, and `detail` what showing every row in detail would add. The tier 1 group fits with all three rows, 240 characters with `fixed`. The tier 2 header and its first row would pass 300, so the plan stops:

```text
[{"header":true,"rows":3,"detail":false},{"header":false,"rows":0,"detail":false}]
{"groups":1,"rows":2,"detail":5} true
```

Detail is added only when nothing else is hidden, one whole group at a time.

## readerly/github

```ts
function githubAnnotations(list: readonly DiagnosticRecord[], cap?: number): string
```

The GitHub Actions workflow commands that the `text` renderer writes on GitHub Actions, as [Formats](/guide/formats#github-actions) shows. It returns one line per annotation and prints nothing. A custom renderer or another tool can call it:

```ts [annotate.ts]
import { githubAnnotations } from "readerly/github";

process.stderr.write(
  githubAnnotations([
    {
      severity: "error",
      code: "ACME020",
      message: "Port 3000:3001 is taken, 100% of the time",
      docs: "https://acme.dev/codes/ACME020",
      file: "src/a,b.ts",
      line: 2,
      column: 7,
    },
    { severity: "warn", code: "ACME021", message: "No file, still annotated" },
  ]),
);
```

It writes two lines:

```text
::error title=ACME020,file=src/a%2Cb.ts,line=2,col=7::Port 3000:3001 is taken, 100%25 of the time%0Ahttps://acme.dev/codes/ACME020
::warning title=ACME021::No file, still annotated
```

- Infos are skipped. The cap, 10 by default, counts errors and warnings separately, in input order.
- `title` is the `code`, then come `file`, `line` and `col`. A record without a `file` gets a command with the `title` only. A range on one line adds `endLine` and `endColumn`; a range over several lines gives `line` and `endLine` only.
- `docs` goes on a second line of the message.
- Messages escape `%`, `\r` and `\n`. Property values also escape `:` and `,`.

## readerly/progress

```ts
function createProgress(label: string, options?: ProgressOptions): Progress
```

The same progress line as `out.progress`, without `createOut`. It always prints, so you decide when to call it. [Recipes](/guide/recipes#progress) shows what it prints.

| Option | Default | Meaning |
| --- | --- | --- |
| `stderr` | `process.stderr` | Where the line goes. `isTTY` picks the bar or the plain line. |
| `now` | `Date.now` | The clock, in milliseconds. |
| `shortLabel` | `label` | The label for a terminal too narrow for `label`. |
| `intro` | none | A line printed once before the first progress line, off a terminal only. |
| `unit` | `files` | What `done` and `total` count, in the plain line. |

## readerly/prompt

```ts
function canPrompt(detection: Detection): boolean
function ask(spec: AskSpec): Promise<string>
function confirm(spec: ConfirmSpec): Promise<boolean>
function readInput(source: string | undefined, io?: Partial<Io>): Promise<Record<string, unknown> | undefined>
```

`canPrompt` is true for a terminal reader with stdin and stderr on a TTY, so a tool with its own prompt library can call `canPrompt(detect({ agent: isAgent }))`. It reads no flags or format settings. `ask` and `confirm` require a prompt-capable detection, `profile.interactive`, and a current `profile.format` of `text`. They resolve a value through the steps on [Prompts and input](/guide/prompts#asking-for-a-value). `readInput` parses an `--input` value: inline JSON, `@file`, or `@-` for stdin, and returns `undefined` when `source` is.

`AskSpec` and `ConfirmSpec` take the fields `out.ask` and `out.confirm` take, plus `profile`, `input`, `flush`, `onDefault` and `io`, which `createOut` fills in. Called directly, `flush` runs before a prompt writes anything and `onDefault` runs when the default answers without asking. The declarations are in [`src/prompt.ts`](https://github.com/words-with-agents/readerly/blob/main/src/prompt.ts).

## readerly/envelope

```ts
function failure(kind: FailureKind, message: string, extra?: FailureExtra): Failure
function actionRequired(message: string, missing: Missing[], extra?: Omit<FailureExtra, "missing" | "status" | "exitCode">): FailureError
function toFailure(error: unknown): Failure
class FailureError extends Error { readonly failure: Failure }
const exitCodes: { readonly ok: 0; readonly failed: 1; readonly usage: 2 };
```

`failure` gives `usage` and `action_required` exit code 2 and the others 1, unless `extra.exitCode` says otherwise. `extra` takes the error fields (`code`, `why`, `fix`, `docs`, `file`) plus `schema`, `status`, `exitCode`, `missing` and `rerun`. `actionRequired` builds the `FailureError` `out.ask` throws, with a `missing` list. `toFailure` keeps a `FailureError`'s failure and turns anything else into `runtime`, keeping the `code`, `why`, `fix`, `docs` (or evlog's `link`) and first `sources` entry of a nostics or evlog error. See [Failures and exit codes](/guide/failures).

## readerly/tree

```ts
function tree(headline: string, branches: ReadonlyArray<readonly [label: string, text: string]>, style?: Style): string
```

The shape `text` prints diagnostics in, for any headline and branches, with no trailing newline:

```ts [explain.ts]
import { tree } from "readerly/tree";

console.log(
  tree("ACME001 Route handler reads process.env", [
    ["why", "The value is fixed at build time"],
    ["fix", "Read it inside the handler"],
  ]),
);
```

It prints:

```text
ACME001 Route handler reads process.env
├▶ why: The value is fixed at build time
╰▶ fix: Read it inside the handler
```

Pass `createStyle(true)` as the third argument to make the headline and labels bold and the glyphs dim.

## readerly/nostics

```ts
function fromNostics(d: DiagnosticLike, severity?: Severity): DiagnosticRecord
function nosticsReporter(sink: DiagnosticSink): (d: DiagnosticLike, options?: { method?: NosticsMethod }) => void
function nosticsFormatter(detection: Detection, style?: Style): (d: DiagnosticLike, options?: { method?: NosticsMethod }) => string
type NosticsMethod = "log" | "warn" | "error";
```

`nosticsReporter` hands each diagnostic to a sink such as `out`, as [Recipes](/guide/recipes#nostics) shows. `fromNostics` converts one: a nostics `Diagnostic`, its `toJSON()`, or any object of that shape. nostics has no level, so the severity defaults to `warn`.

| nostics | `DiagnosticRecord` |
| --- | --- |
| `code`, else `name` | `code` |
| `message`, else `why` | `message` |
| `why`, when it differs from `message` | `why` |
| `fix`, `docs`, `data` | the same fields |
| `sources` | `sources`, and the first one as `file`, `line` and `column` |

A source in `file:line:column` or `file:line` form gives the location. Any other string becomes `file` alone. Windows paths such as `C:/a.ts:4:2` keep their drive letter.

`nosticsFormatter` renders one diagnostic as a string, with no severity word and no trailing newline, for a tool that prints through its own logger. The `method` maps to a severity the same way. A coding agent gets one plain line, `CODE file:line:column message. why: … fix: … docs: <url>`, with each part only when the diagnostic has it. CI on GitHub Actions gets the text tree, then a `::warning` or `::error` workflow command on the next line, and none for `log`. Everyone else gets the text tree with a `see:` branch for `docs`, styled when you pass a `style`. [Recipes](/guide/recipes#a-logger-that-prints-the-level) has a Nuxt-style example.

## readerly/consola

```ts
function consolaReporter(options?: {
  detection?: Detection;
  io?: Partial<Io>;
  fallback?: ConsolaReporterLike;
}): ConsolaReporterLike
```

A [consola](https://github.com/unjs/consola) reporter, matched by shape, so readerly doesn't depend on consola. `detection` defaults to `detect()` over `io`, and `io` to `processIo()`. A coding agent gets one line per log, `type tag message`, with no badge, blank lines or color, and backticks kept. A `box` prints its title and text as plain lines. On GitHub Actions the line is the same, and `warn`, `error` and `fatal` add a `::warning` or `::error` workflow command, unless the text already has one, as `nosticsFormatter`'s output does. Everyone else gets `fallback`, or the plain line when there is none.

The args are joined the way consola's basic reporter joins them: strings with spaces, an `Error` as its message, stack frames and cause, anything else inspected. Fatal, error and warn go to consola's `stderr`, the rest to its `stdout`. [Recipes](/guide/recipes#consola-and-nuxt) wires it into Nuxt's logger.

```ts
function consolaCollector(options: ConsolaReporterOptions & {
  tool: string;
  command?: string;
  full?: { path: string; write(chunk: string): unknown };
}): { reporter: ConsolaReporterLike; end(verdict?: Verdict): number }
```

The same reporter for a one-shot command such as `nuxt build`. A coding agent gets nothing until you call `end()`, then one `agent` report from `createOut`: the verdict first, then a row per group, then the footer. Everyone else gets what `consolaReporter` prints, live, and `end()` only returns the exit code.

`fatal` and `error` logs count as errors, `warn` as a warning, and other types only in the verdict's `from N logs in 2m 5s`, whose time is the span between the first and last log's date. Logs group by severity and by the message's leading `[…]` token, such as `[NUXT_B1024]` or `[plugin rolldown:vite-resolve]`, or the consola tag if there is no token. Logs without either group separately by message. The row is the first paragraph of the group's first message on one line, backticks kept, with `(+9 more)` when the group has more. With `full`, each log is also written to it as the plain line `consolaReporter` prints, and the report ends with `next: cat <path>   (all N log lines)`, quoting the path when needed. `end()` returns 0, 1 or 2 as `out.end()` does.

## Root-only exports and types

```ts
function processIo(): Io
function countsText(counts: Counts): string
function verdictWord(status: Status): string
function withFlag(rerun: string, flags: string): string
```

`processIo` reads `process.env`, the process streams and `Date.now()` each time a field is read. `countsText` gives `2 errors, 1 warning`, or `no problems`. `verdictWord` gives `ok`, `failed` or `action required`. `withFlag("acme check src -- extra", "--fix")` is `acme check src --fix -- extra`.

The shared types come from `readerly`, declared in [`src/types.ts`](https://github.com/words-with-agents/readerly/blob/main/src/types.ts):

```ts
type Env = Readonly<Record<string, string | undefined>>;
type Reader = "agent" | "ci" | "terminal" | "pipe";
type Format = "text" | "agent" | "json" | "jsonl" | (string & {});
type Severity = "error" | "warn" | "info";
type Status = "ok" | "failed" | "action_required";
type FailureKind = "usage" | "config" | "runtime" | "action_required";
```

`DiagnosticRecord` is on [Diagnostics](/guide/diagnostics#the-record), `Io` on [Testing](/guide/testing#a-fake-io), `Profile` [above](#readerlyprofile), and the `Failure` document on [Failures and exit codes](/guide/failures#action_required).
