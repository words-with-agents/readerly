---
title: "API: createOut and subpaths"
description: Reference for createOut, the Out interface, all 13 readerly subpath exports, root-only helper functions and shared TypeScript types.
navigation.order: 13
navigation.group: Reference
navigation.title: API
icon: i-lucide-code
---

Most commands need only `createOut`. A **subpath** (such as `readerly/detect`) imports one lower-level layer without loading the rest; the built-in renderers are not exported and are reached only through `createOut`.

## createOut

```ts
function createOut<Result extends object = object>(options: OutOptions<Result>): Out<Result>
```

Resolves the profile from `argv`, `io` and detection, collects entries, and renders through the picked format's renderer. Returns an `Out<Result>` where `Result` types `out.set()` and `summary`. Throws `No renderer for format <name>.` when the picked format has no renderer; a bad `--format` or `--max-chars` does not throw here (see [Wire the reader flags](/guide/flags#bad-reader-flags-and-verbose)).

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `tool` | `string` | required | Tool name for verdicts, reruns, schema and `<TOOL>_FORMAT`. |
| `command` | `string` | | Subcommand name, such as `"check"`. |
| `version` | `string` | | Version for the JSONL `version` record (`tool@version`). |
| `schema` | `string` | `` `${tool}.${command ?? "run"}/v1` `` | Schema name in JSON and JSONL output. |
| `argv` | `readonly string[]` | | Arguments after the command; reader flags are read and `rest` builds reruns. |
| `formats` | `readonly string[]` | | Extra format names accepted beyond the built-in four. |
| `renderers` | `Partial<Record<string, Renderer<Result>>>` | | Custom or replacement renderer per format name. |
| `render` | `Renderer<Result>["render"]` | | Replaces every format's rendering and wins over `renderers`. |
| `summary` | `(result: Partial<Result>, counts: Counts) => string \| undefined` | | Text appended after the verdict counts. |
| `maxRows` | `number` | `50` | Row cap for a `terminal` reader on `text`. |
| `stderrOnly` | `boolean` | `false` | Routes stdout to stderr without changing format, color or budget; suppresses `--verbose` and `out.debug()` in `json` and `jsonl`. |
| `io` | `Partial<Io>` | `processIo()` | Process boundary (`env`, streams, `now`); missing fields fall back to the process. |
| `detection` | `Detection` | `detect()` | Detection to use instead of calling `detect()` on `io`. |

## Out

| Member | Returns / behavior |
| --- | --- |
| `readonly profile: Profile` | Resolved [`Profile`](/guide/detect#resolveprofile). |
| `log(text: string): void` | Streams to stdout in `text` (hidden by `--quiet`), writes a `log` record in `jsonl`, budgets in `agent`, dropped in `json`. |
| `debug(text: string): void` | Writes to stderr only with `--verbose`, except in `stderrOnly` `json` and `jsonl`. |
| `error`, `warn`, `info(d: string \| DiagnosticInput): void` | Adds a diagnostic of that severity (`DiagnosticInput` is `DiagnosticRecord` without `severity`). |
| `diagnostic(d: DiagnosticRecord): void` | Adds a full diagnostic carrying its own `severity`. |
| `set(fields: Partial<Result>): void` | Merges `fields` into `result` with `Object.assign`. |
| `next(command: string, reason?: string): void` | Adds a suggested next command. |
| `progress(label: string, options?: OutProgressOptions): Progress` | Returns a real progress line on stderr in `text` unless `--quiet`; no-op elsewhere. Accepts `shortLabel`, `intro` and `unit`. |
| `confirm(question: ConfirmQuestion): Promise<boolean>` | Resolves a boolean from flag, `--input`, env, `--yes`, prompt or default. |
| `ask(question: AskQuestion): Promise<string>` | Resolves a string from flag, `--input`, env, prompt or default. |
| `write(answer: string): void` | Sets the command's answer; a second call replaces the first. |
| `fail(error: unknown): number` | Renders `error` (or the stored usage failure if a reader flag was bad) and returns its exit code. |
| `end(verdict?: { status?: Status; summary?: string }): number` | Renders the run and returns `0` (`ok`), `1` (`failed`) or `2` (`action_required`). `verdict.summary` wins for this run. Rejected reader flags return `2`. |

Calling `end` or `fail` twice throws `out.end or out.fail was already called.` (if `end()` throws while rendering, `fail()` can still be called).

## Subpaths

| Subpath | Exports | Documented on |
| --- | --- | --- |
| `readerly` | All subpath exports below, root helpers and all shared types | This page |
| `readerly/out` | `createOut`, `OutOptions`, `Out`, `Verdict`, `DiagnosticInput`, `OutProgressOptions`, `ConfirmQuestion`, `AskQuestion` | This page |
| `readerly/detect` | `detect`, `DetectInput`, `ciName`, `hosts`, `Host`, `Marker` | [Detection and profile](/guide/detect#readerlydetect) |
| `readerly/profile` | `resolveProfile`, `ProfileInput`, `formatEnvName`, `readerFlags` | [Detection and profile](/guide/detect#readerlyprofile) |
| `readerly/color` | `colorDecision`, `colorEnabled`, `createStyle`, `ColorInput` | [Helpers](/guide/helpers#readerlycolor) |
| `readerly/budget` | `DEFAULT_REPORT_BUDGET`, `planBudget`, `planGroups`, `shownGroups`, `hiddenCounts`, `hasHidden`, `BudgetGroup`, `BudgetUnit`, `GroupShown`, `BudgetHidden`, `PlannedGroup` | [Helpers](/guide/helpers#readerlybudget) |
| `readerly/github` | `githubAnnotations` | [Helpers](/guide/helpers#readerlygithub) |
| `readerly/progress` | `createProgress`, `ProgressOptions` | [Helpers](/guide/helpers#readerlyprogress) |
| `readerly/prompt` | `canPrompt`, `ask`, `confirm`, `readInput`, `PromptSpec`, `AskSpec`, `ConfirmSpec` | [Helpers](/guide/helpers#readerlyprompt) |
| `readerly/envelope` | `failure`, `actionRequired`, `FailureError`, `toFailure`, `exitCodes`, `FailureExtra` | [JSON document and JSON Lines](/guide/json#readerlyenvelope) |
| `readerly/tree` | `tree` | [Helpers](/guide/helpers#readerlytree) |
| `readerly/nostics` | `fromNostics`, `nosticsReporter`, `nosticsFormatter`, `DiagnosticLike`, `NosticsMethod` | [nostics and consola](/guide/integrations#readerlynostics) |
| `readerly/consola` | `consolaReporter`, `consolaCollector`, `ConsolaReporterOptions`, `ConsolaCollectorOptions`, `ConsolaCollector`, `ConsolaReporterLike`, `ConsolaLogLike`, `ConsolaStream` | [nostics and consola](/guide/integrations#readerlyconsola) |

## Root helpers

```ts
function processIo(): Io
function countsText(counts: Counts): string
function verdictWord(status: Status): string
function withFlag(rerun: string, flags: string): string
function failureCode(error: Failure["error"]): string | undefined
```

| Helper | Returns |
| --- | --- |
| `processIo()` | `Io` reading `process.env`, process streams and `Date.now()` lazily on each access. |
| `countsText(counts)` | `"2 errors, 1 warning"`, or `"no problems"` when all counts are zero. |
| `verdictWord(status)` | `"ok"`, `"failed"` or `"action required"`. |
| `withFlag(rerun, flags)` | `rerun` with `flags` inserted before `--` (`withFlag("acme check src -- extra", "--fix")` -> `"acme check src --fix -- extra"`). |
| `failureCode(error)` | `error.code`, or `undefined` when `error.message` already starts with `<code>:`. |

## Shared types

```ts
type Env = Readonly<Record<string, string | undefined>>;
type Reader = "agent" | "ci" | "terminal" | "pipe";
type Format = "text" | "agent" | "json" | "jsonl" | (string & {});
type Severity = "error" | "warn" | "info";
type Status = "ok" | "failed" | "action_required";
type FailureKind = "usage" | "config" | "runtime" | "action_required";
interface Writer { write(chunk: string): unknown; isTTY?: boolean; columns?: number; }
interface StdinLike { isTTY?: boolean; [Symbol.asyncIterator]?(): AsyncIterator<unknown>; }
```

The root also exports `DiagnosticSink`, `Progress`, `ProgressUpdate`, `Entry`, `Counts`, `Missing`, `Failure`, `Style`, `StyleFormat`, `Verbosity`, [`DiagnosticRecord`](/guide/diagnostics#the-record), [`Io`](/guide/testing#a-fake-io), [`Profile`](/guide/detect#resolveprofile) and [`Renderer`](/guide/custom-format#the-renderer-interface).
