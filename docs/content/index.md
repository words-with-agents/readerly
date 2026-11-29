---
title: readerly
description: Reader-aware output for CLIs. One command prints for a person, a coding agent, CI, a pipe or a JSON parser, each in the form that reader needs.
layout: home
seo.title: readerly · One output, shaped for each reader
---

::readerly-hero
# One output, shaped for each reader

A command reports its findings once. readerly works out who runs it and prints color and prompts for a person, short lines for a coding agent, annotations for CI, and JSON for a program.

#agents
```text
Add readerly to this CLI, following https://readerly.loadsheet.dev/guide/installation.
Wrap each command with createOut, report findings with out.diagnostic, and return out.end() as the exit code.
Run one command as yourself and once with --format json, and check both outputs.
```

#humans
```sh pm
pnpm add readerly
```
::

## Run it as each reader

This is `acme check`, the example from the guide, running readerly's source in your browser. Pick a reader and watch the same findings change shape.

::readerly-demo
::

## Who reads the output

readerly tells [readers](/guide/readers) apart from the environment and whether each stream is a terminal, so the tool needs no option for it.

::card-group
:::card{title="People" icon="i-lucide-square-terminal" to="/guide/diagnostics"}
Color, a tree under each finding, prompts on stderr
:::

:::card{title="Coding agents" icon="i-lucide-bot" to="/guide/agents"}
One line per finding, no prompts, under 8,000 characters
:::

:::card{title="GitHub Actions" icon="i-simple-icons-githubactions" to="/integrations/github-actions"}
Annotations on the lines they point at
:::

:::card{title="Programs" icon="i-lucide-braces" to="/guide/json"}
One JSON document, or one record per line
:::
::

## Same findings, two readers

A person gets the reason under each finding. An agent gets the verdict on line 1 and the command that fixes it.

::code-group
```text [Terminal]
✖ 2 errors, 1 warning in 212 files (0.8s)

error ACME001  src/app.ts:14:3  Route handler reads process.env at module scope
├▶ why: The value is fixed at build time
╰▶ fix: Read it inside the handler
error ACME004  src/db.ts:3:1  Top-level await in a server entry
╰▶ fix: Move the call into the plugin setup
warn  ACME010  vite.config.ts:8:5  Alias shadows a workspace package

next: acme explain <code>   (explains one code)
```

```text [Coding agent]
acme check: failed. 2 errors, 1 warning in 212 files (0.8s).
error ACME001 src/app.ts:14:3 Route handler reads process.env at module scope. fix: Read it inside the handler
error ACME004 src/db.ts:3:1 Top-level await in a server entry. fix: Move the call into the plugin setup
warn ACME010 vite.config.ts:8:5 Alias shadows a workspace package
next: acme check --fix   (applies 2 safe fixes)
next: acme explain <code>   (explains one code)
```
::

readerly has no dependencies and needs Node 22.12 or later. It isn't a CLI framework: your tool keeps its [argument parser](/integrations/argument-parsers).
