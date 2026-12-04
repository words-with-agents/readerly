---
title: Shared flags
description: The reader flags every readerly command accepts, how readerly scans them out of argv, the color rule, and how --verbose explains each decision.
navigation.order: 9
icon: i-lucide-flag
---

Every command built on readerly accepts the same reader flags. `createOut` scans them out of the `argv` you pass, with `readerFlags(argv)` from [`src/flags.ts`](https://github.com/words-with-agents/readerly/blob/main/src/flags.ts).

| Flag | What it changes |
| --- | --- |
| `--format <name>` | The [format](/guide/formats): `text`, `agent`, `json`, `jsonl`, or one the tool adds. |
| `--json` | The same as `--format json`. `--format` wins when both are given. |
| `--full` | Turns the agent [budget](/guide/agents#budget) and the terminal's row cap off, and adds each diagnostic's `why` and `docs`. |
| `--max-chars <n>` | Sets the budget to `n` characters, a positive integer. `--full` wins over it. |
| `--color`, `--no-color` | Turns color on or off in `text` and your own formats. The last one given wins. |
| `--no-input`, `--non-interactive` | Turns prompts off. A prompt with a default uses it; one without fails with `action_required`. |
| `--yes`, `-y` | Answers yes to an `out.confirm` nothing else answered, except one that asks for a typed name. |
| `--verbose` | Prints the profile's reasons and `out.debug()` lines on stderr, except in [`stderrOnly` JSON and JSONL](/guide/formats#what-a-parser-can-rely-on). |
| `--quiet` | In `text`, drops `out.log()` lines, info rows and the progress line. The verdict still counts the infos. |
| `--input <json\|@file\|@->` | Passes answers as JSON, a file or stdin. See [Prompts and input](/guide/prompts#input-as-json). |

`--verbose` and `--quiet` cancel each other, and the last one given wins. There is no `-v` or `-q`: `-v` usually means `--version`, so readerly leaves both to your tool.

## How the scan works

`readerFlags` never throws and doesn't change the array you pass. A flag that takes a value accepts `--format json` or `--format=json`. A missing value, or a next argument that starts with `--`, leaves it empty, and the run fails with `--format needs a value.`

Everything else goes to `rest`, in order: positional arguments, your tool's own flags, `-v`. The scan stops at `--`, so `acme lint -- --json` passes `--json` to your tool.

```ts [flags.ts]
import { readerFlags } from "readerly/profile";

readerFlags(["check", "--json", "src", "--fix", "--max-chars", "10"]);
// { json: true, maxChars: "10", rest: ["check", "src", "--fix"], full: false, … }
```

Hand `rest` to your argument parser, as [Get started](/guide/installation#wire-your-argument-parser) shows. readerly also builds rerun commands such as `acme check src` from `rest`, so reader flags never appear in a `next:` or `hidden:` line unless a line needs `--full`.

## Color

`agent`, `json` and `jsonl` never print an escape code, even with `--color`. For `text` and [your own formats](/guide/formats#your-own-format), readerly takes the first signal that applies:

1. `--color` or `--no-color`.
2. `FORCE_COLOR`: off for `0` or `false`, on for any other value, the empty string included.
3. `NO_COLOR` with any non-empty value turns color off.
4. Color is off when stdout is not a TTY, even for what readerly writes to stderr.
5. `TERM=dumb` turns color off.
6. Otherwise, color is on.

`out.profile.color` holds the result. Use it when you color something yourself; [API](/guide/api#readerlycolor) covers `colorDecision` and `createStyle`.

## Seeing why with --verbose

With `--verbose`, `createOut` writes `profile.why` to stderr once, the first time the command prints anything. A coding agent running `acme check --verbose` gets:

```text
format: agent (detected agent (AI_AGENT))
color: false (format agent)
interactive: false (reader is agent)
budget: 8000 (format agent)
```

The same run with `--json` in a pipe:

```text
format: json (--json)
color: false (format json)
interactive: false (reader is pipe)
budget: Infinity (no budget for pipe on json)
```

When a command prints something you didn't expect, run it with `--verbose` first. Each line names the flag, variable or detection result that decided it.
