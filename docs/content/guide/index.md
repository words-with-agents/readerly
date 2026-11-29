---
title: Introduction to readerly
description: readerly works out who reads a CLI's output, a person, a coding agent, CI, a pipe or a JSON parser, and shapes the output for that reader.
navigation.order: 1
navigation.title: Introduction
icon: i-lucide-book-open
---

`readerly` gives a CLI reader-aware output. A command reports its findings once, and readerly decides who reads them and prints them in the form that reader needs. One output, shaped for each reader.

| Reader | What it gets |
| --- | --- |
| A person at a terminal | `text`: color, a `├▶ ╰▶` tree under each finding, rows capped at 50, prompts on stderr |
| A coding agent | `agent`: no color, no prompts, one line per finding, verdict on line 1, under 8,000 characters |
| CI | `text` with no prompts and no row cap; on GitHub Actions, annotations on stderr |
| A pipe | `text` with no prompts and no row cap, and no color unless forced |
| A program that passed `--format json` or `jsonl` | one JSON document, or one JSON record per line |

[Readers](/guide/readers) explains how readerly tells them apart, and [Formats](/guide/formats) shows each output byte for byte.

## Three layers

readerly is built in three layers, and each one works without the layers above it.

1. **Detection and profile.** `detect()` names the reader. `resolveProfile()` turns the reader, the [shared flags](/guide/flags) and the environment into a `Profile`: format, color, prompts and budget. From `readerly/detect`, `readerly/profile` and `readerly/color`.
2. **Parts you can use alone.** The agent budget, GitHub annotations, the progress line, prompts, the failure envelope, the `├▶ ╰▶` tree and the nostics bridge. From `readerly/budget`, `/github`, `/progress`, `/prompt`, `/envelope`, `/tree` and `/nostics`.
3. **`createOut`.** The console a command writes to. It collects diagnostics, results and next steps, then renders them once for the reader and returns the exit code. From `readerly/out`, or from `readerly`, which exports all three layers.

readerly is not a CLI framework. Your tool keeps its argument parser: readerly scans the shared flags and hands back the rest. See [Argument parsers](/integrations/argument-parsers).

It has no dependencies. Color comes from `node:util` `styleText` and prompts from `node:readline`. It needs Node 22.12 or later.

::card-group
:::card{title="Installation" icon="i-lucide-download" to="/guide/installation"}
Wrap one command and run it as each reader
:::

:::card{title="Coding agents" icon="i-lucide-bot" to="/guide/agents"}
What an agent gets, and the harnesses readerly knows
:::

:::card{title="Formats" icon="i-lucide-file-text" to="/guide/formats"}
`text`, `agent`, `json` and `jsonl`, and how one is picked
:::

:::card{title="API" icon="i-lucide-code" to="/guide/api"}
Every export, by subpath
:::
::
