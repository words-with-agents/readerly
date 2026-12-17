---
title: JSON document and JSON Lines
description: Schema for readerly's JSON document, JSONL stream records, failure and action_required documents, parser guarantees and readerly/envelope.
navigation.order: 16
navigation.group: Reference
icon: i-lucide-braces
---

A **JSON document** is the object `--json` prints at run end. A **JSONL record** is one line from `--format jsonl`. An **envelope** (`readerly/envelope`) carries a failure across formats.

## The JSON document

```ts [sizes.ts]
import { createOut } from "readerly";

const out = createOut<{ packages: { name: string; bytes: number }[] }>({ tool: "acme", command: "sizes", version: "1.2.0", argv: process.argv.slice(2) });
const packages = [
  { name: "core", bytes: 48210 },
  { name: "cli", bytes: 12044 },
  { name: "docs", bytes: 310772 },
];
out.set({ packages });
for (const p of packages) out.log(p.name.padEnd(5) + String(p.bytes).padStart(7) + " bytes");
out.warn({ code: "ACME030", message: "docs is over 300 kB", file: "packages/docs/package.json", fix: "Move the images out of the package" });
out.error({ code: "ACME031", message: "cli has no license field", file: "packages/cli/package.json", line: 1, column: 1, why: "npm publish warns without it", fix: 'Add "license": "MIT"', docs: "https://acme.dev/codes/ACME031" });
out.next("acme sizes --why docs", "lists the largest files");
process.exitCode = out.end();
```

Indented two spaces (`out.log()` lines are omitted):

```sh
node sizes.ts --format json
```

```json [Output]
{
  "schema": "acme.sizes/v1",
  "status": "failed",
  "summary": {
    "error": 1,
    "warn": 1,
    "info": 0
  },
  "diagnostics": [
    {
      "severity": "warn",
      "code": "ACME030",
      "message": "docs is over 300 kB",
      "file": "packages/docs/package.json",
      "fix": "Move the images out of the package"
    },
    {
      "severity": "error",
      "code": "ACME031",
      "message": "cli has no license field",
      "file": "packages/cli/package.json",
      "line": 1,
      "column": 1,
      "why": "npm publish warns without it",
      "fix": "Add \"license\": \"MIT\"",
      "docs": "https://acme.dev/codes/ACME031"
    }
  ],
  "result": {
    "packages": [
      {
        "name": "core",
        "bytes": 48210
      },
      {
        "name": "cli",
        "bytes": 12044
      },
      {
        "name": "docs",
        "bytes": 310772
      }
    ]
  },
  "next": [
    {
      "command": "acme sizes --why docs",
      "reason": "lists the largest files"
    }
  ]
}
```

| Field | Holds |
| --- | --- |
| `schema` | `<tool>.<command>/v1` (`<tool>.run/v1` without `command`), or `createOut({ schema })`. Bump `schema` yourself when the result shape changes. |
| `status` | `"ok"`, `"failed"` or `"action_required"`. |
| `summary` | `{ error, warn, info }` counts. |
| `diagnostics` | All [`DiagnosticRecord`](/guide/diagnostics#the-record) items in call order, including `data`, with no cap or budget. |
| `result` | Merged `out.set()` fields, starting from `{}`. |
| `next` | `{ command, reason? }` items (`reason` omitted when absent), plus skipped prompts. |
| `answer` | Present only when `out.write()` was called. |

## The JSONL stream

```sh
node sizes.ts --format jsonl
```

<!-- prettier-ignore -->
```text [Output]
{"type":"version","schema":"acme.sizes/v1","tool":"acme@1.2.0"}
{"type":"log","message":"core   48210 bytes"}
{"type":"log","message":"cli    12044 bytes"}
{"type":"log","message":"docs  310772 bytes"}
{"type":"diagnostic","severity":"warn","code":"ACME030","message":"docs is over 300 kB","file":"packages/docs/package.json","fix":"Move the images out of the package"}
{"type":"diagnostic","severity":"error","code":"ACME031","message":"cli has no license field","file":"packages/cli/package.json","line":1,"column":1,"why":"npm publish warns without it","fix":"Add \"license\": \"MIT\"","docs":"https://acme.dev/codes/ACME031"}
{"type":"next","message":"acme sizes --why docs","reason":"lists the largest files"}
{"type":"result","status":"failed","message":"1 error, 1 warning","data":{"packages":[{"name":"core","bytes":48210},{"name":"cli","bytes":12044},{"name":"docs","bytes":310772}]}}
```

Every JSONL record starts with `type`. The `version` record writes with the first entry, or at the end when none occurred.

| `type` | When | Fields |
| --- | --- | --- |
| `version` | First | `schema`, `tool` (`name@version`, or `name` without `version`). |
| `diagnostic` | On each diagnostic call | All `DiagnosticRecord` fields. |
| `log` | On each `out.log()` | `message`. |
| `next` | On each `out.next()` | `message` (command), optional `reason`. |
| `error` | On failure, before `result` | Error fields, plus optional `missing` and `rerun`. |
| `answer` | At end, before `result` | `message` (only when `out.write()` set one). |
| `result` | Last, at `end()` or `fail()` | `status`, `message` (counts/summary, or error message on failure), `data` (`result`, or `{}` if unserializable on failure). |

## What a parser can rely on

- Stdout carries only JSON or JSONL (`--verbose` and `out.debug()` go to stderr); [`stderrOnly`](/guide/api#createout) moves output to stderr and suppresses verbose/debug.
- Progress prints nothing, ANSI escapes never appear, and readerly never waits for stdin unless `--input @-` is passed.
- Default exits are `0` for `ok`, `2` for `action_required` and `1` for `failed` (`2` for `usage`). Failures can override `status` and `exitCode` independently.

## The failure document

Failures keep only `schema`, `status`, `error`, plus optional `missing` and `rerun`.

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

```sh
node fail.ts --format jsonl
```

<!-- prettier-ignore -->
```text [Output]
{"type":"version","schema":"acme.build/v1","tool":"acme"}
{"type":"error","code":"ACME_CONFIG","why":"The build needs one entry point","fix":"Add entry: \"src/index.ts\" to acme.config.ts","docs":"https://acme.dev/config#entry","file":"acme.config.ts","message":"acme.config.ts has no entry."}
{"type":"result","status":"failed","message":"acme.config.ts has no entry.","data":{}}
```

## The `action_required` document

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

```sh
node deploy.ts --prod --json
```

```json [Output]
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
      "choices": [
        "personal",
        "team"
      ]
    }
  ],
  "rerun": "acme deploy --prod --account <account>"
}
```

## readerly/envelope

```ts
function failure(kind: FailureKind, message: string, extra?: FailureExtra): Failure
function actionRequired(message: string, missing: Missing[], extra?: Omit<FailureExtra, "missing" | "status" | "exitCode">): FailureError
function toFailure(error: unknown): Failure
class FailureError extends Error { readonly failure: Failure }
const exitCodes: { readonly ok: 0; readonly failed: 1; readonly usage: 2 }
interface FailureExtra { code?: string; why?: string; fix?: string; docs?: string; file?: string; schema?: string; status?: Status; exitCode?: number; missing?: Missing[]; rerun?: string }
```

| Export | Behavior |
| --- | --- |
| `failure` | Builds `Failure` (`exitCode` `2` for `usage`/`action_required`, else `1`; `extra.schema` replaces JSON failure schema; `extra.status` overrides status). |
| `actionRequired` | Returns a `FailureError` with `status: "action_required"` and `exitCode: 2`. |
| `toFailure` | Keeps `FailureError.failure`; wraps other values as `runtime` (reading nostics/evlog fields, or `String(value)` / `"Unknown error."` for non-`Error`). |
| `FailureError` | Sets `name` to `"FailureError"` and `message` to `failure.error.message`. |
| `exitCodes` | `{ ok: 0, failed: 1, usage: 2 }`. |
