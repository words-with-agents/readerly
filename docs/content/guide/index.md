---
title: Introduction to readerly
description: Write a CLI command's output once, and readerly prints it for a person, a coding agent, CI, a pipe or a JSON parser.
navigation.order: 1
navigation.title: Introduction
icon: i-lucide-book-open
---

readerly works out who reads a command's output and prints it for that reader. You report findings, prompts and the next steps once, with [`createOut`](/guide/api), and never check who runs the command.

```ts [check.ts]
import { createOut } from "readerly";

const out = createOut({ tool: "acme", command: "check", argv: process.argv.slice(2) });
out.error({ code: "ACME001", message: "Route handler reads process.env at module scope", file: "src/app.ts", line: 14 });
process.exitCode = out.end();
```

`createOut` reads the flags, the TTY and the environment, then sorts the run into one of four readers:

::card-group
:::card{title="Terminal" icon="i-lucide-square-terminal" to="/guide/readers"}
A person: color, a tree of findings, and prompts
:::

:::card{title="Agent" icon="i-lucide-bot" to="/guide/agents"}
A coding agent: the verdict first, one line per finding, a budget
:::

:::card{title="CI" icon="i-simple-icons-githubactions" to="/guide/formats#github-actions"}
A CI job: the log, plus GitHub annotations
:::

:::card{title="Pipe" icon="i-lucide-arrow-right-left" to="/guide/readers"}
Another program or a file: plain text, no prompts
:::
::

## Four formats

| Format | Picked for | Writes |
| --- | --- | --- |
| `text` | A person, CI, a pipe | Findings on stdout; prompts, progress and failures on stderr |
| `agent` | A coding agent | The report on stdout, under an 8,000-character budget |
| `json` | `--format json` or `--json` | One document on stdout, also on failure |
| `jsonl` | `--format jsonl` | One record per line, as entries happen |

A reader that can't answer a prompt gets a `next:` line with the flag that answers it. Start with [Get started](/guide/installation), or read the full [API](/guide/api).
