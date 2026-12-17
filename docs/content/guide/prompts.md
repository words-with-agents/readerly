---
title: Ask for input
description: Resolve user input with out.ask and out.confirm from flags, --input JSON, env vars, prompts or defaults without hanging agents or CI.
navigation.order: 6
navigation.group: Build a command
icon: i-lucide-message-circle-question
---

A **question** asks `out.ask` for a string or `out.confirm` for a boolean. Only a person who can answer sees a prompt; other readers receive a flag or [`action_required`](/guide/failures#action_required).

## Ask for a string

Parse your flags and pass each result as `value`. The `name` field keys `--input` and `missing`.

```ts [deploy.ts]
import { parseArgs } from "node:util";
import { createOut, readerFlags } from "readerly";

const argv = process.argv.slice(2);
const out = createOut({ tool: "acme", command: "deploy", argv });
try {
  const { values } = parseArgs({ args: readerFlags(argv).rest, options: { prod: { type: "boolean" }, account: { type: "string" }, region: { type: "string" } } });
  const account = await out.ask({
    name: "account",
    message: "Account",
    flag: "--account",
    env: "ACME_ACCOUNT",
    choices: ["personal", "team"],
    value: values.account,
  });
  const region = await out.ask({ name: "region", message: "Region", flag: "--region", default: "eu", value: values.region });

  out.write("Deployed " + account + " to " + region + ".");
  process.exitCode = out.end();
} catch (error) {
  process.exitCode = out.fail(error);
}
```

Before writing `? ` on stderr, readerly prints prior findings to stdout so `out.end()` prints only new output. Typing `team` then Enter, then Enter at a terminal (line 1 shows in color).

```sh
node deploy.ts --prod
```

```text [Output]
✔ no problems
? Account (personal/team): team
? Region (default eu): 

Deployed team to eu.
```

As an agent, `--account` uses `region`'s default and adds `next:`; omitting `--account` exits `2`.

```sh
CLAUDECODE=1 node deploy.ts --prod --account team
```

```text [Output]
acme deploy: ok. no problems.
Deployed team to eu.
next: acme deploy --prod --account team --region <region>
```

```sh
CLAUDECODE=1 node deploy.ts --prod
```

```text [Output]
acme deploy: action required. --account is required.
fix: Pass it with --account, ACME_ACCOUNT, --input '{"account": …}'.
missing: --account (ACME_ACCOUNT), one of personal, team
rerun: acme deploy --prod --account <account>
```

| Step | Source | Rules |
| --- | --- | --- |
| 1 | Flag `value` | Beats `--input`; outside `choices` exits `2` (`usage`). |
| 2 | `--input` by `name` | `null` counts as omitted; outside `choices` exits `2`. |
| 3 | Non-empty `env` | Outside `choices` exits `2`. |
| 4 | `--yes` / `-y` | `out.confirm` only; skipped when `requireExact` is set. |
| 5 | Prompt (`profile.interactive`) | Bad choice or empty reply without default asks again; Enter with default takes it. |
| 6 | `default` | Adds `next:` only when `flag` is set (with `reason` on `out.confirm` if set; omitted when `confirm` has `default: true`). |
| 7 | `action_required` | Exits `2` with `missing` and optional `rerun`. |

## Who gets a prompt

Prompting requires `reader` `terminal`, `format` `text`, TTY stdin and stderr, and neither `--no-input` nor `--non-interactive`. The `profile.why.interactive` field names the first failing condition. Agents (including Gemini CLI and Cline in a TTY), CI, pipes, `json` and `jsonl` never prompt. Use [`canPrompt`](/guide/helpers#readerlyprompt) with your own prompt library.

## Input as JSON

Pass **`--input`** with inline JSON, `@path` or `@-` (stdin) keyed by `name`.

```sh
node deploy.ts --prod --input '{"account":"team","region":"us"}'
echo '{"account":"team"}' | node deploy.ts --prod --input @-
```

It is read at most once and only when a question lacks a flag `value`. Only `--input @-` and allowed prompts read stdin. Read and parse errors exit `2` (`usage`) and can show a file path. Parse errors hide inline JSON. Validation errors can print individual values.

```sh
CLAUDECODE=1 node deploy.ts --prod --input @answers.json
```

<!-- prettier-ignore -->
```text [Output]
acme deploy: failed. --input could not read answers.json: ENOENT: no such file or directory, open 'answers.json'.
fix: Pass --input a JSON object, @file or @- for stdin.
```

## Confirm and `requireExact`

Declare boolean flags without a parser default so absent flags stay `undefined`.

| Mode | Rules |
| --- | --- |
| `out.confirm` | `y`/`yes`/`true`/`1` confirm, `n`/`no`/`false`/`0` refuse (any case); supplied answers accept booleans or these strings (JSON numbers fail with `usage`); Enter takes default (`false` if unset); invalid replies ask again; prompt shows `(Y/n)` for `default: true`, else `(y/N)`. |
| `requireExact` | Typed answer must match literally without trimming (any other typed reply returns `false`); a supplied mismatch fails with `usage` unless it is `false` or a no string; neither `--yes` nor `default: true` confirms; when no prompt can run, `default: false` returns `false` and adds `next:` with `<flag> <requireExact>` (shell-quoted) when `flag` is set. |

```ts [drop.ts]
import { parseArgs } from "node:util";
import { createOut, readerFlags } from "readerly";

const argv = process.argv.slice(2);
const out = createOut({ tool: "acme", command: "db drop", argv });
try {
  const { values } = parseArgs({ args: readerFlags(argv).rest, options: { confirm: { type: "string" } } });
  const ok = await out.confirm({
    name: "confirm",
    message: "Drop prod-db?",
    flag: "--confirm",
    requireExact: "prod-db",
    value: values.confirm,
  });

  if (ok) out.write("Dropped prod-db.");
  process.exitCode = out.end();
} catch (error) {
  process.exitCode = out.fail(error);
}
```

At a terminal, `node drop.ts` prompts `? Drop prod-db? Type prod-db to confirm: `. As an agent, it exits `2`.

```sh
CLAUDECODE=1 node drop.ts
```

```text [Output]
acme db drop: action required. --confirm is required.
fix: Pass it with --confirm, --input '{"confirm": …}'.
missing: --confirm
rerun: acme db drop --confirm prod-db
```

## Next

- [Stop with a failure and an exit code](/guide/failures#action_required), `action_required` formats
- [Test each reader](/guide/testing), fake `Io` prompts
- [Helpers](/guide/helpers#readerlyprompt), `ask`, `confirm`, `readInput` and `canPrompt`
