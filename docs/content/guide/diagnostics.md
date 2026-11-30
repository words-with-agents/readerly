---
title: Diagnostics
description: The DiagnosticRecord fields, the out.error, warn, info and diagnostic calls, how text prints each finding, the row cap, the glyphs and the verdict line.
navigation.order: 5
icon: i-lucide-list-tree
---

A diagnostic is one finding your command reports, such as a lint error or a config warning. You add them while the command runs, and readerly prints them once, at the end, for the reader.

## The record

Every diagnostic is a `DiagnosticRecord` from [`src/types.ts`](https://github.com/words-with-agents/readerly/blob/main/src/types.ts). It follows the nostics shape and adds a location.

| Field | Type | What it holds |
| --- | --- | --- |
| `severity` | `"error" \| "warn" \| "info"` | Required. Errors fail the run. |
| `code` | `string` | A stable rule or error code, such as `ACME001`. |
| `message` | `string` | Required. One sentence about what is wrong. |
| `why` | `string` | The reason it matters. |
| `fix` | `string` | What to change. |
| `docs` | `string` | A URL that explains the code. |
| `file` | `string` | Path of the file the finding is in. |
| `line`, `column` | `number` | Where it starts. |
| `endLine`, `endColumn` | `number` | Where it ends. Only GitHub annotations use them. |
| `sources` | `string[]` | Source locations, as nostics reports them. |
| `data` | `unknown` | Anything else. `json` and `jsonl` carry it; `text` and `agent` don't print it. |

## Adding diagnostics

`out.error`, `out.warn` and `out.info` take a message string or a record without `severity`. `out.diagnostic` takes a full record, for when the severity comes from your own rule table.

```ts [lint.ts]
out.error({
  code: "ACME001",
  message: "Route handler reads process.env at module scope",
  why: "The value is fixed at build time",
  fix: "Read it inside the handler",
  docs: "https://acme.dev/rules/ACME001",
  file: "src/app.ts",
  line: 14,
  column: 3,
});
out.warn({ code: "ACME010", message: "Alias shadows a workspace package", file: "vite.config.ts", line: 8, column: 5 });
out.info("Cache was cold");
```

Nothing prints when you call them. readerly collects and counts the records, and renders them at `out.end()`, or earlier when a [prompt](/guide/prompts) needs the screen. `jsonl` is the exception: it writes each record as you add it. With `--quiet`, `text` drops infos and logs from the report but still counts them.

## How text prints them

A person at a terminal gets the verdict, then one row per finding, errors first, then warnings, then infos. Each row is the severity padded to five characters (`error`, `warn `, `info `), the code, the location as `file:line:column` and the message, separated by two spaces. Below it, one branch per field: `why:`, `fix:`, and `see:` with the `docs` URL under `--full`. [Get started](/guide/installation#run-it-twice) shows the full output.

| Glyph | Color | Means |
| --- | --- | --- |
| `✖` | red | The run failed, or the failure that stopped it |
| `⚠` | yellow | Errors or warnings in a run that didn't fail, or `action_required` |
| `✔` | green | The run finished clean, as `✔ no problems` |
| `├▶` `╰▶` | dim | A branch of the row above; `╰▶` is the last |
| `… N more` | dim | Rows the row cap hid, with the rerun command |
| `next:` | none | A command to run next, then its reason |
| `?` | none | A prompt waiting for an answer, on stderr |
| `█ ░` | none | A progress bar, on stderr |

Severity labels are red, yellow and cyan; the verdict, each headline and the branch labels are bold. Color is never the only signal: with color off, every glyph and word stays, so a pipe or CI log reads the same. A tool built on readerly uses these glyphs the same way and adds no others.

## The row cap

A terminal shows at most 50 rows; set `maxRows` in `createOut` to change it. The rest collapse into one dim line. With `maxRows: 3`:

```text
✖ 1 error, 4 warnings, 1 info

error ACME001  src/app.ts:14:3  Route handler reads process.env at module scope
├▶ why: The value is fixed at build time
╰▶ fix: Read it inside the handler
warn  ACME010  packages/p1/vite.config.ts:8:5  Alias shadows a workspace package
warn  ACME010  packages/p2/vite.config.ts:8:5  Alias shadows a workspace package
… 3 more (rerun: acme lint --full)
```

The cap applies only to the `terminal` reader on `text`. CI logs, pipes and `--full` get every row. In `agent`, the [budget](/guide/agents#budget) decides what fits instead.

## The verdict

The verdict is the counts, an optional summary and a status.

- **Counts.** `2 errors, 1 warning`. Severities with no records are left out; a run with none says `no problems`.
- **Summary.** Text after the counts, such as `in 212 files (0.8s)`. Pass `summary: (result, counts) => string | undefined` to `createOut`, or a string to `out.end({ summary })`.
- **Status.** `failed` when there is at least one error, else `ok`. Pass `out.end({ status })` to decide it yourself.

A tool that tolerates errors can end with `ok`:

```ts [lint.ts]
out.error("Unused export");
return out.end({ status: "ok", summary: "(errors tolerated)" });
```

The exit code is 0, and a coding agent gets:

```text
acme lint: ok. 1 error (errors tolerated).
error Unused export
```

In `text`, that verdict shows `⚠`, because the counts still hold an error. Only a `failed` status shows `✖`.
