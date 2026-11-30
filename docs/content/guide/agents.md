---
title: Coding agents
description: What a coding agent gets from a readerly command, the one-line layout, verdict on line 1, next lines, the 8,000-character budget and --full.
navigation.order: 3
icon: i-lucide-bot
---

When the reader is a coding agent, readerly prints the `agent` format: plain text on stdout, verdict on line 1, no prompts, and an 8,000-character budget.

## What an agent gets

A coding agent running `acme check` from [`test/golden`](https://github.com/words-with-agents/readerly/blob/main/test/golden) gets:

```text
acme check: failed. 2 errors, 1 warning in 212 files (0.8s).
error ACME001 src/app.ts:14:3 Route handler reads process.env at module scope. fix: Read it inside the handler
error ACME004 src/db.ts:3:1 Top-level await in a server entry. fix: Move the call into the plugin setup
warn ACME010 vite.config.ts:8:5 Alias shadows a workspace package
next: acme check --fix   (applies 2 safe fixes)
next: acme explain <code>   (explains one code)
```

- **Verdict on line 1.** Agent hosts cut the middle of long output, so line 1 always names the command, status and full counts.
- **No color and no glyphs.** No escape codes, no `✖`, no tree. Each diagnostic is one line with its `fix:` appended. `why:` and `docs:` appear only with `--full`.
- **No prompts.** When a prompt has a default, readerly uses it and appends a `next:` line with the flag that changes it (`acme check --fix`). Without a default, the command fails with `action_required` and exit code 2. See [Prompts and input](/guide/prompts).
- **Failures on stdout.** Failures print to stdout in this format too, so an agent sees the error, fix and rerun command in one read.

## Budget

`DEFAULT_REPORT_BUDGET` in [`src/budget.ts`](https://github.com/words-with-agents/readerly/blob/main/src/budget.ts) is `8000` characters, below Claude Code's 30,000-character Bash limit and Codex's 10,000-token cap.

| Case | `profile.budget` | `profile.why.budget` |
| --- | --- | --- |
| `--full` | `Infinity` | `--full` |
| `--max-chars <n>` | `n` | `--max-chars` |
| format `agent` | `8000` | `format agent` |
| agent reader on `text` | `8000` | `agent reader on text` |
| anything else | `Infinity` | `no budget for <reader> on <format>` |

Only the `agent` renderer enforces `profile.budget`. `text`, `json` and `jsonl` print every line regardless.

## What survives truncation

The `agent` renderer keeps or drops whole lines and never slices a line mid-sentence:

1. **Verdict first.** Line 1 always prints with the full counts.
2. **`next:` lines before rows.** Suggested commands survive a tight budget.
3. **Errors before warnings.** Then errors, warnings, infos and logs. No warning enters while an error is hidden.
4. **One of each code.** Inside each severity, rows group by code and fill round-robin, so 120 copies of one warning never crowd out another code.

The first line that would pass the budget stops the plan. Everything after it moves into the `hidden:` footer.

## The `hidden:` footer

When anything is dropped, the last line names every hidden kind (`error`, `warn`, `info`, `log`, or `lines` of an `out.write()` answer) and gives two rerun commands:

```text
warn ACME010 packages/pkg-91/vite.config.ts:8:5 Alias shadows a workspace package
next: acme lint --fix   (applies 3 safe fixes)
hidden: 29 warn. rerun: acme lint --full, or acme lint --format json
```

readerly reserves space for the longest possible footer before planning the cut. If the budget is smaller than the verdict and footer combined, those required lines still print past the budget.

## `--max-chars` and `--full`

`--max-chars <n>` sets the budget to any positive integer. A lint with 3 errors and 120 warnings under `--max-chars 600` prints 511 characters:

```text
acme lint: failed. 3 errors, 120 warnings.
error ACME001 src/routes/r1.ts:14:3 Route handler reads process.env at module scope. fix: Read it inside the handler
error ACME001 src/routes/r2.ts:14:3 Route handler reads process.env at module scope. fix: Read it inside the handler
error ACME001 src/routes/r3.ts:14:3 Route handler reads process.env at module scope. fix: Read it inside the handler
next: acme lint --fix   (applies 3 safe fixes)
hidden: 120 warn. rerun: acme lint --full, or acme lint --format json
```

`--full` removes the budget and adds `why:` and `docs:` to each line. A non-positive-integer `--max-chars` is a usage failure with exit code 2.

On a failure under a tight budget, the verdict, `missing:` and `rerun:` always stay, even if they exceed `--max-chars`. `fix:` drops first with `hidden: fix. rerun: <command> --full` (and if a custom profile combines `full: true` with a finite budget, `docs:` and `why:` drop before `fix:`).

To use the budget planner without `createOut`, see [`planBudget`](/guide/api#readerlybudget).
