---
title: Flags
description: The reader flags every readerly command accepts, and the environment variables that change its output.
icon: i-lucide-flag
navigation.order: 3
---

`createOut` reads these from `argv` and leaves the rest to the command. `readerFlags(argv)` from `readerly/profile` does the same on its own.

## --format

```sh
acme check --format json
```

Picks the format: `text`, `agent`, `json`, `jsonl`, or one the tool adds with `formats`. Any other value, or none, fails with exit 2.

## --json

The same as `--format json`. `--format` wins when both are given.

## --max-chars

```sh
acme check --max-chars 2000
```

The character budget for an agent's report, 8000 by default. What doesn't fit is left out, and a `hidden:` line says how much and how to see it. It takes a positive integer.

## --full

Shows everything: no budget for an agent, and no hidden rows at a terminal.

## --color and --no-color

Turn color on or off. They win over `FORCE_COLOR` and `NO_COLOR`.

## --no-input

Never asks. A question takes its default, or the command fails with the flag to pass. `--non-interactive` does the same.

## --yes

```sh
acme check --yes
```

Answers yes to every confirm, except one that asks for an exact name. `-y` does the same.

## --input

```sh
acme deploy --input '{"account": "team"}'
```

Answers by name, from inline JSON, from a file with `@file`, or from stdin with `@-`. A flag such as `--account` wins over it.

## --verbose

Prints `out.debug` lines, and why readerly picked the format, color, prompts and budget, on stderr.

## --quiet

In the `text` format, leaves out logs, info diagnostics and progress. The last of `--verbose` and `--quiet` wins.

## `--`

Ends the reader flags. Everything after it goes to the command as it is.

## ACME_FORMAT

```sh
ACME_FORMAT=json acme check
```

Sets the format without a flag. The name comes from the tool: `vite-doctor` reads `VITE_DOCTOR_FORMAT`. A value that isn't a format is ignored.

## FORCE_COLOR

Turns color on, or off with `0` or `false`. It wins over `NO_COLOR`.

## NO_COLOR

Turns color off. `agent`, `json` and `jsonl` never have color.

## AI_AGENT

```sh
AI_AGENT=claude-code acme check
```

Says an agent reads the output, which then gets the `agent` format. `AI_AGENT=0` or empty rules an agent out. See [Readers](/readers).

## CI

Says CI reads the output. In GitHub Actions (`GITHUB_ACTIONS`), the `text` format also writes errors and warnings that have a file as annotations on stderr.
