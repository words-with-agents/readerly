---
title: Prompts and input
description: How a command asks a person, and how every other reader passes the answer instead.
icon: i-lucide-message-circle-question
navigation.order: 4
---

Only a person at a terminal is asked. An agent, CI or a pipe never waits on stdin: the answer comes from a flag, `--input` or a variable, or the command uses the default and says how to change it.

## confirm

```ts
const fix = await out.confirm({
  name: "fix",
  flag: "--fix",
  default: false,
  message: "Apply 2 safe fixes?",
  reason: "applies 2 safe fixes",
});
```

At a terminal it asks `? Apply 2 safe fixes? (y/N)`. Every other reader gets the default, and a default of no adds the next line `acme check --fix` with its reason. Pass the flag's value as `value` once the command has parsed it.

## ask

```ts
const account = await out.ask({
  name: "account",
  flag: "--account",
  env: "ACME_ACCOUNT",
  choices: ["personal", "team"],
  message: "Account",
});
```

`ask` takes a string, from `choices` when they are given. With no answer and no default, the command fails with exit 2, naming the flag, the variable and `--input` as ways to pass it, and `acme deploy --account <account>` as the command to run instead.

## Where an answer comes from

::steps
### The flag
Such as `--account team`, as `value`.

### `--input`
`--input '{"account": "team"}'`, by name, from inline JSON, `@file` or `@-` for stdin.

### The variable
Such as `ACME_ACCOUNT=team`.

### `--yes`
For a confirm only.

### A prompt
Only for a person at a terminal, on the `text` format, with stdin and stderr on a TTY and no `--no-input`.

### The default
With a next line that names the flag.

### A failure
`action_required`, exit 2, with what is missing and the command to run instead.
::

## A confirm that needs the name

```ts
await out.confirm({
  name: "project",
  flag: "--delete",
  message: "Delete acme-web?",
  requireExact: "acme-web",
});
```

Only the typed name confirms it, at the prompt or as the flag's value. `--yes` and a default of `true` don't.
