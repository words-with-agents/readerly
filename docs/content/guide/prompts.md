---
title: Prompts and input
description: How out.ask and out.confirm get a value from a flag, --input, an env var, a prompt or a default, which readers get a prompt, and destructive confirms.
navigation.order: 7
icon: i-lucide-message-circle-question
---

`out.ask` and `out.confirm` get a value your command needs. They prompt only a person who can answer; every other reader gets a flag to pass instead of a question that waits forever.

## Who gets a prompt

Checking `process.stdin.isTTY` isn't enough: Gemini CLI and Cline run commands in a real TTY. readerly asks only when all of these hold:

- the reader is `terminal` and the format is `text`,
- stdin and stderr are TTYs,
- neither `--no-input` nor `--non-interactive` is passed.

`profile.interactive` holds the answer, and `profile.why.interactive` names the condition that failed, such as `reader is agent`. Coding agents, CI, pipes, `json` and `jsonl` never see a prompt.

A tool with its own prompt library can ask the reader half of that rule with `canPrompt(profile.detection)` from `readerly/prompt`. It is true for a terminal reader with stdin and stderr on a TTY, and leaves the format (flag or env) and `--no-input` to `profile.interactive`.

## Asking for a value

`out.ask` resolves a string. Parse your own flags and pass what you found as `value`; readerly uses `flag` and `env` to look up the other sources and to name them when the value is missing.

```ts [deploy.ts]
const account = await out.ask({
  name: "account",
  message: "Account",
  flag: "--account",
  env: "ACME_ACCOUNT",
  choices: ["personal", "team"],
  value: values.account,
});
const region = await out.ask({ name: "region", message: "Region", flag: "--region", default: "eu", value: values.region });
```

`name` is the key in `--input` and in the `missing` list. A value outside `choices` from a flag, `--input` or the env is a usage failure; a prompt asks again.

Each source runs only when the one before it gave nothing:

| Step | Source | Example |
| --- | --- | --- |
| 1 | The flag, as `value` | `--account team` |
| 2 | `--input`, by `name` | `--input '{"account":"team"}'` |
| 3 | The env var, when not empty | `ACME_ACCOUNT=team` |
| 4 | A prompt, when one may run | `? Account (personal/team): ` |
| 5 | The default, plus a `next:` line naming the flag | `default: "eu"` |
| 6 | `action_required`, exit code 2 | |

With `--account team` and no region, a coding agent gets the default and the way to change it:

```text
acme deploy: ok. no problems.
Deployed team to eu.
next: acme deploy --prod --account team --region <region>
```

When nothing gives a value, the command stops with exit code 2 and tells the caller what to pass. A coding agent running `acme deploy --prod` gets:

```text
acme deploy: action required. --account is required.
fix: Pass it with --account, ACME_ACCOUNT, --input '{"account": …}'.
missing: --account (ACME_ACCOUNT), one of personal, team
rerun: acme deploy --prod --account <account>
```

[Failures and exit codes](/guide/failures#action_required) shows it in the other formats.

## Input as JSON

`--input` passes several values at once, keyed by `name`: inline JSON, `@path` for a file, or `@-` for stdin.

```sh
acme deploy --prod --input '{"account":"team","region":"us"}'
echo '{"account":"team"}' | acme deploy --prod --input @-
```

A flag beats `--input`. Nothing else reads stdin, so without `--input @-` an open, empty pipe can't hang the command. Bad input is a usage failure whose message never echoes what you passed.

## Confirming

`out.confirm` resolves a boolean through the same steps, with `--yes` or `-y` between the env var and the prompt:

```ts [check.ts]
const fix = await out.confirm({
  name: "fix",
  flag: "--fix",
  value: values.fix,
  default: false,
  message: "Apply 2 safe fixes?",
  reason: "applies 2 safe fixes",
});
```

Declare `--fix` in your parser without a default, so `values.fix` is `undefined` when the flag is absent and the later steps still run. A person at a terminal gets `? Apply 2 safe fixes? (y/N) ` on stderr. `y`, `yes`, `true` and `1` confirm; `n`, `no`, `false` and `0` refuse; an empty answer takes the default. When no prompt may run, a default of `false` adds `next: acme check --fix   (applies 2 safe fixes)`. A default of `true` adds nothing, because the command already did what the flag would.

Before a prompt writes anything, readerly prints the findings collected so far to stdout, so the question appears below them. After the answer, `out.end()` prints only what is new.

## Destructive confirms

Set `requireExact` to make the person type a name. Neither `--yes` nor a default confirms it.

```ts [drop.ts]
const ok = await out.confirm({
  name: "confirm",
  message: "Drop prod-db?",
  flag: "--confirm",
  requireExact: "prod-db",
  value: values.confirm,
});
```

A person at a terminal gets `? Drop prod-db? Type prod-db to confirm: `. A coding agent that passed `--yes` gets:

```text
acme db drop: action required. --confirm is required.
fix: Pass it with --confirm, --input '{"confirm": …}'.
missing: --confirm
rerun: acme db drop --confirm prod-db
```
