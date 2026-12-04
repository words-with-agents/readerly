---
title: Failures and exit codes
description: readerly's exit codes, out.fail and the failure kinds, how each format prints a failure, action_required, and bad reader flags.
navigation.order: 8
icon: i-lucide-circle-x
---

A failure is a run that stopped before it could report findings: a bad flag, a broken config, a missing input or a thrown error. readerly prints it in the reader's format, with an exit code that says what to do next.

## Exit codes

| Code | Meaning | Comes from |
| --- | --- | --- |
| `0` | ok | `out.end()` with status `ok` |
| `1` | failed | Errors in the run, a `config` or `runtime` failure |
| `2` | change the invocation | A `usage` failure or `action_required` |
| `3+` | your tool's own | `failure(kind, message, { exitCode })` |

Code 2 means running the same command again gives the same result. An agent reads the `fix:`, `missing:` and `rerun:` lines and changes the command.

## Stopping a command

Throw a `FailureError` from anywhere, and return `out.fail(error)` from the `catch`:

```ts [build.ts]
import { createOut } from "readerly";
import { FailureError, failure } from "readerly/envelope";

export async function build(argv: string[]): Promise<number> {
  const out = createOut({ tool: "acme", command: "build", argv });
  try {
    const config = await loadConfig();
    if (!config.entry) {
      throw new FailureError(
        failure("config", "acme.config.ts has no entry.", {
          code: "ACME_CONFIG",
          why: "The build needs one entry point",
          fix: 'Add entry: "src/index.ts" to acme.config.ts',
          docs: "https://acme.dev/config#entry",
          file: "acme.config.ts",
        }),
      );
    }
    return out.end();
  } catch (error) {
    return out.fail(error);
  }
}
```

| Kind | For | Exit code |
| --- | --- | --- |
| `usage` | A bad flag or value | `2` |
| `config` | A config file that can't be used | `1` |
| `runtime` | Anything that broke while running; any other thrown `Error` | `1` |
| `action_required` | An input only the caller can give | `2` |

`out.fail` takes anything thrown and returns the exit code. `out.ask` and `out.confirm` throw `action_required` and usage failures, so the same `catch` reports those. Call `out.fail` or `out.end` once; a second call throws. [API](/guide/api#readerlyenvelope) lists `actionRequired`, `toFailure` and the `Failure` type.

## How each format prints it

In `text`, a failure goes to stderr, so `acme build > report.txt` keeps it out of the report. In `agent`, `json` and `jsonl` it goes to stdout, so a program parsing stdout gets one document either way. The `config` failure above, exit code 1:

::code-group

```text [text (stderr)]
✖ ACME_CONFIG acme.config.ts acme.config.ts has no entry.
├▶ why: The build needs one entry point
├▶ fix: Add entry: "src/index.ts" to acme.config.ts
╰▶ see: https://acme.dev/config#entry
```

```text [agent]
acme build: failed. ACME_CONFIG acme.config.ts acme.config.ts has no entry.
fix: Add entry: "src/index.ts" to acme.config.ts
```

```json [json]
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

::

A coding agent gets `why:` and `docs:` only with `--full`. Under a tight budget the verdict, `missing:` and `rerun:` always stay. In `jsonl`, a failure adds an `error` record before `result`.

A thrown `Error("ENOSPC: no space left on device")` is a `runtime` failure. A coding agent gets:

```text
acme build: failed. ENOSPC: no space left on device.
```

A thrown nostics `Diagnostic` or evlog `EvlogError` keeps its guidance, read by shape, so readerly depends on neither. `code`, `why`, `fix`, and `docs` (evlog's `link`) carry over, and the first of a diagnostic's `sources` becomes `file`. The code and file go before the message, as in a diagnostic's row:

```text
acme build: failed. ACME_E001 acme.config.ts:3:1 Config is missing.
fix: Run acme init.
```

## action_required

`acme deploy --prod` without an account exits with code 2. A person at a terminal gets this on stderr, with stdout empty; a coding agent gets the same lines on stdout after a verdict, as [Prompts and input](/guide/prompts#asking-for-a-value) shows.

```text
✖ --account is required.
├▶ fix: Pass it with --account, ACME_ACCOUNT, --input '{"account": …}'.
├▶ missing: --account (ACME_ACCOUNT), one of personal, team
╰▶ rerun: acme deploy --prod --account <account>
```

With `--json`:

```json
{
  "schema": "acme.deploy/v1",
  "status": "action_required",
  "error": {
    "fix": "Pass it with --account, ACME_ACCOUNT, --input '{\"account\": …}'.",
    "message": "--account is required."
  },
  "missing": [
    {
      "field": "account",
      "flag": "--account",
      "env": "ACME_ACCOUNT",
      "choices": ["personal", "team"]
    }
  ],
  "rerun": "acme deploy --prod --account <account>"
}
```

`missing` lists each input with its flag, env var and choices. `rerun` is the invocation with the flag added and reader flags such as `--json` left out.

## Bad reader flags

A bad `--format` or `--max-chars` doesn't throw from `createOut`. readerly stores the usage failure and prints it at `out.end()` or `out.fail()`, exit code 2, as [Formats](/guide/formats#how-readerly-picks-one) shows. A question asked after one throws that failure before it prompts.

## Your own exit codes

```ts [build.ts]
throw new FailureError(failure("runtime", "Tests failed to start.", { exitCode: 3 }));
```

`out.fail` returns `3`. readerly reserves 0, 1 and 2, so document what your other codes mean.
