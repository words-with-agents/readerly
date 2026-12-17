---
title: nostics and consola
description: "Reference for readerly/nostics and readerly/consola: fromNostics, nosticsReporter, nosticsFormatter, consolaReporter and consolaCollector."
navigation.order: 17
navigation.group: Reference
icon: i-lucide-plug
---

Reference for `readerly/nostics` and `readerly/consola`. Both match by shape so readerly depends on neither library. See [Use with other libraries](/guide/recipes#nostics) for runs.

## readerly/nostics

### fromNostics

```ts
function fromNostics(d: DiagnosticLike, severity?: Severity): DiagnosticRecord
```

Converts a nostics `Diagnostic`, its `toJSON()`, or any `DiagnosticLike` object; `severity` defaults to `"warn"`.

| nostics field | `DiagnosticRecord` field |
| --- | --- |
| `code`, else `name` | `code` |
| `message`, else `why` | `message` |
| `why` (when different from `message`) | `why` |
| `fix`, `docs`, `data` | `fix`, `docs`, `data` |
| `sources` | `sources`, plus `sources[0]` parsed as `file`, `line`, `column` |

A `sources[0]` value matching `file:line:column` or `file:line` sets location and keeps Windows drive letters (`C:/a.ts:4:2`). Other strings set `file` alone.

### nosticsReporter

```ts
function nosticsReporter(sink: DiagnosticSink): (d: DiagnosticLike, options?: { method?: NosticsMethod }) => void
type NosticsMethod = "log" | "warn" | "error"
```

Forwards each diagnostic to `sink`. It maps `"error"` to `"error"`, `"log"` to `"info"`, and `"warn"` or omitted to `"warn"`.

### nosticsFormatter

```ts
function nosticsFormatter(detection: Detection, style?: Style): (d: DiagnosticLike, options?: { method?: NosticsMethod }) => string
```

Returns a formatter with no severity word and no trailing newline.

| Reader | Output |
| --- | --- |
| `agent` | Plain line `CODE file:line:column message. why: … fix: … docs: <url>`, omitting unset parts. |
| `ci` (`github-actions`) | Text tree plus `::warning` or `::error` on the next line (none for `log`). |
| Every other reader | Text tree with `see:` for `docs`, styled when `style` is passed. |

## readerly/consola

### consolaReporter

```ts
function consolaReporter(options?: ConsolaReporterOptions): ConsolaReporterLike
```

Arguments join like consola's basic reporter: strings with spaces, `Error` with stack and cause, others inspected. Levels below `2` (`fatal`, `error`, `warn`) go to consola's `stderr`; the rest go to `stdout`.

| Option | Default | Description |
| --- | --- | --- |
| `detection` | `detect()` over `io` | Reader classification. |
| `io` | `processIo()` | Streams and environment. |
| `fallback` | none | Reporter for readers other than `agent` and GitHub Actions. |

| Reader | Output |
| --- | --- |
| `agent` | Plain line `type tag message`, backticks kept, no badge or color (`box` prints tag, title and text). |
| `ci` (`github-actions`) | Plain line plus `::warning`/`::error` for `warn`, `error`, `fatal` unless text already has one. |
| Every other reader | `fallback`, or the plain line when none is set. |

### consolaCollector

```ts
function consolaCollector(options: ConsolaCollectorOptions): ConsolaCollector
interface ConsolaCollectorOptions extends ConsolaReporterOptions { tool: string; command?: string; full?: { path: string; write(chunk: string): unknown } }
interface ConsolaCollector { reporter: ConsolaReporterLike; end(verdict?: Verdict): number }
```

For `agent`, logs buffer until `end()` prints one `agent` report via `createOut`. Other readers get live `consolaReporter` output and write nothing to `full`. Their `end()` prints nothing and returns `1` on any `fatal` or `error` (else `0`), unless `verdict.status` overrides it.

For `agent` only, `fatal` and `error` form error groups and `warn` forms warning groups. All logs count toward `from N logs in <first..last date span>` unless `verdict.summary` replaces it, and other types appear only there. Logs group by severity and leading `[…]` token, else `tag`, else message. Each group counts once in the verdict and prints its first paragraph, adding `(+N more)` for repeats. With `full`, `agent` runs also write every plain log to `full.write` and add `next: cat <path>   (all N log lines)` (shell-quoted, `./` before leading `-`). Calling `end()` returns `0`, `1` or `2`.
