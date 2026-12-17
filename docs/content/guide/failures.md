---
title: Stop with a failure and an exit code
description: Report fatal errors with FailureError and out.fail, return exit codes 0 to 3+, handle action_required, and emit JSON errors on stdout.
navigation.order: 5
navigation.group: Build a command
icon: i-lucide-circle-x
---

A **failure** stops a command before it reports findings, such as a bad flag or broken config. Each failure has a **failure kind** (`usage`, `config`, `runtime` or `action_required`) that sets its default exit code.

## Exit codes and failure kinds

Exits `0`, `1` and `2` are reserved. Pass `exitCode` to `failure()` for tool-specific codes `3` and up.

| Code | Meaning | Failure kinds and sources |
| --- | --- | --- |
| `0` | `ok` | `out.end()` with status `ok` |
| `1` | `failed` | Error diagnostics, `config` (unusable config), or `runtime` (crash or thrown `Error`) |
| `2` | change invocation | `usage` (bad flag or value) or `action_required` (missing caller input) |
| `3+` | tool-defined | `failure(kind, message, { exitCode })` |

## Stop a command with `out.fail`

Throw a `FailureError` from anywhere and return `out.fail(error)` in `catch`. The same `catch` handles `action_required` and `usage` failures from `out.ask` and `out.confirm`.

```ts [fail.ts]
import { createOut } from "readerly";
import { FailureError, failure } from "readerly/envelope";

const argv = process.argv.slice(2);
const out = createOut({ tool: "acme", command: "build", argv });
try {
  if (argv.includes("thrown")) throw new Error("ENOSPC: no space left on device");
  if (argv.includes("exit3")) throw new FailureError(failure("runtime", "Tests failed to start.", { exitCode: 3 }));
  if (argv.includes("usage")) throw new FailureError(failure("usage", "Unknown option --watch.", { fix: "Run acme build --help" }));
  throw new FailureError(
    failure("config", "acme.config.ts has no entry.", {
      code: "ACME_CONFIG",
      why: "The build needs one entry point",
      fix: 'Add entry: "src/index.ts" to acme.config.ts',
      docs: "https://acme.dev/config#entry",
      file: "acme.config.ts",
    }),
  );
} catch (error) {
  process.exitCode = out.fail(error);
}
```

In `text`, failures print on stderr (keeping redirected stdout clean) with `see:` shown without `--full`. At a terminal (shown in color there, exit code `1`).

```sh
node fail.ts
```

```text [Output]
✖ ACME_CONFIG acme.config.ts acme.config.ts has no entry.
├▶ why: The build needs one entry point
├▶ fix: Add entry: "src/index.ts" to acme.config.ts
╰▶ see: https://acme.dev/config#entry
```

In `agent`, `json` and `jsonl`, failures print on stdout so parsers read one stream. Agents see `why:` and `docs:` only under `--full`. Both runs exit `1`.

```sh
CLAUDECODE=1 node fail.ts
```

```text [Output]
acme build: failed. ACME_CONFIG acme.config.ts acme.config.ts has no entry.
fix: Add entry: "src/index.ts" to acme.config.ts
```

```sh
node fail.ts --json
```

```json [Output]
{
  "schema": "acme.build/v1",
  "status": "failed",
  "error": {
    "code": "ACME_CONFIG",
    "why": "The build needs one entry point",
    "fix": "Add entry: \"src/index.ts\" to acme.config.ts",
    "docs": "https://acme.dev/config#entry",
    "file": "acme.config.ts",
    "message": "acme.config.ts has no entry."
  }
}
```

Running `node fail.ts exit3` exits `3`. Call `out.end` or `out.fail` once ([API](/guide/api#out)).

## Thrown errors

Any non-`FailureError` becomes a `runtime` failure (`exitCode: 1`).

```sh
CLAUDECODE=1 node fail.ts thrown
```

```text [Output]
acme build: failed. ENOSPC: no space left on device.
```

For a thrown nostics `Diagnostic` or evlog `EvlogError`, readerly reads `code`, `why`, `fix` and `docs` (or `link`) by shape without depending on either library. The first `sources` entry becomes `file`. Headlines put `code` and `file` before the message, omitting `code` when it already prefixes the message (`<code>:`).

## `action_required`

An **`action_required`** failure stops with exit code `2` when required caller input is missing. It carries `missing` (`field`, plus optional `flag`, `env` and `choices`) and an optional `rerun`. That `rerun` is generated from the invocation and `flag` without reader flags, or supplied by you.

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

In a pipe, stdout stays empty and stderr prints (exit `2`).

```sh
node deploy.ts --prod
```

```text [Output]
✖ --account is required.
├▶ fix: Pass it with --account, ACME_ACCOUNT, --input '{"account": …}'.
├▶ missing: --account (ACME_ACCOUNT), one of personal, team
╰▶ rerun: acme deploy --prod --account <account>
```

## Next

- [Ask for input](/guide/prompts), turn missing prompts into `action_required`
- [Wire the reader flags](/guide/flags#bad-reader-flags-and-verbose), how bad reader flags fail
- [JSON document and JSON Lines](/guide/json#the-failure-document), failure documents and `readerly/envelope`
