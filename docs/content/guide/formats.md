---
title: Formats
description: The four formats readerly prints, text, agent, json and jsonl, how it picks one, the JSON and JSONL contract, GitHub annotations and your own formats.
navigation.order: 5
icon: i-lucide-file-text
---

A format is how a command's output is written. readerly has four, picks one per run, and a tool can add its own.

| Format | Picked for | Color | Writes |
| --- | --- | --- | --- |
| `text` | A person at a terminal, CI, a pipe | When the [color rule](/guide/flags#color) allows | Findings on stdout; prompts, progress and failures on stderr |
| `agent` | A coding agent | Never | The report and failures on stdout, under a [budget](/guide/agents#budget) |
| `json` | `--format json` or `--json` | Never | One document on stdout, also on failure |
| `jsonl` | `--format jsonl` | Never | One record per line on stdout, as entries happen |

[Diagnostics](/guide/diagnostics) shows the `text` layout and [Coding agents](/guide/agents) the `agent` one.

## How readerly picks one

`resolveProfile()` in [`src/profile.ts`](https://github.com/words-with-agents/readerly/blob/main/src/profile.ts) takes the first of these that is set:

1. `--format <name>`.
2. `--json`, the same as `--format json`. When both are given, `--format` wins.
3. The `<TOOL>_FORMAT` environment variable: the tool name in upper case, with every character other than a letter or digit turned into `_`. `acme` reads `ACME_FORMAT`, `vite-doctor` reads `VITE_DOCTOR_FORMAT`.
4. Detection: `agent` when the [reader](/guide/readers) is an agent, `text` for every other reader.

The format never changes who the reader is. `--format text` under an agent still prints no prompt. A `<TOOL>_FORMAT` value that is not a format is ignored, and `--verbose` says so:

```text
format: text (ACME_FORMAT=yaml ignored, not one of text, agent, json, jsonl; detected pipe (stdout not a TTY))
```

An unknown `--format` value, or `--format` with no value, is a usage failure with exit code 2, printed in the format the other flags and detection pick. In `text` it goes to stderr:

```text
✖ --format yaml is not a format. Use one of: text, agent, json, jsonl.
╰▶ fix: Pass --format with one of: text, agent, json, jsonl.
```

## The json document

`acme check --json` prints [`json.stdout.json`](https://github.com/words-with-agents/readerly/blob/main/test/golden/json.stdout.json):

```json
{
  "schema": "acme.check/v1",
  "status": "failed",
  "summary": {
    "error": 2,
    "warn": 1,
    "info": 0
  },
  "diagnostics": [
    {
      "severity": "error",
      "code": "ACME001",
      "message": "Route handler reads process.env at module scope",
      "why": "The value is fixed at build time",
      "fix": "Read it inside the handler",
      "file": "src/app.ts",
      "line": 14,
      "column": 3
    },
    {
      "severity": "error",
      "code": "ACME004",
      "message": "Top-level await in a server entry",
      "fix": "Move the call into the plugin setup",
      "file": "src/db.ts",
      "line": 3,
      "column": 1
    },
    {
      "severity": "warn",
      "code": "ACME010",
      "message": "Alias shadows a workspace package",
      "file": "vite.config.ts",
      "line": 8,
      "column": 5
    }
  ],
  "result": {
    "files": 212,
    "durationMs": 840
  },
  "next": [
    {
      "command": "acme check --fix",
      "reason": "applies 2 safe fixes"
    },
    {
      "command": "acme explain <code>",
      "reason": "explains one code"
    }
  ]
}
```

| Field | What it holds |
| --- | --- |
| `schema` | `<tool>.<command>/v1`, or `<tool>.run/v1` without a `command`. Pass `schema` to `createOut` to name it, and bump the version when the shape of `result` changes. |
| `status` | `"ok"`, `"failed"` or `"action_required"`. |
| `summary` | The counts, as `{ error, warn, info }`. |
| `diagnostics` | Every [`DiagnosticRecord`](/guide/diagnostics#the-record) in the order added, with `data` if set. No row cap, no budget. |
| `result` | What `out.set()` merged, starting from `{}`. |
| `next` | Each `out.next()` as `{ command, reason }`, plus the lines skipped prompts add. |
| `answer` | Only when the command called `out.write()`. |

Logs from `out.log()` are left out. On a failure the document keeps only what a caller needs to act: `schema`, `status`, `error`, and `missing` and `rerun` when the failure has them. [Failures and exit codes](/guide/failures) shows one.

## The jsonl stream

`acme check --format jsonl` prints [`jsonl.stdout.jsonl`](https://github.com/words-with-agents/readerly/blob/main/test/golden/jsonl.stdout.jsonl):

```text
{"type":"version","schema":"acme.check/v1","tool":"acme@1.2.0"}
{"type":"diagnostic","severity":"error","code":"ACME001","message":"Route handler reads process.env at module scope","why":"The value is fixed at build time","fix":"Read it inside the handler","file":"src/app.ts","line":14,"column":3}
{"type":"diagnostic","severity":"error","code":"ACME004","message":"Top-level await in a server entry","fix":"Move the call into the plugin setup","file":"src/db.ts","line":3,"column":1}
{"type":"diagnostic","severity":"warn","code":"ACME010","message":"Alias shadows a workspace package","file":"vite.config.ts","line":8,"column":5}
{"type":"next","message":"acme check --fix","reason":"applies 2 safe fixes"}
{"type":"next","message":"acme explain <code>","reason":"explains one code"}
{"type":"result","status":"failed","message":"2 errors, 1 warning in 212 files (0.8s)","data":{"files":212,"durationMs":840}}
```

Every record has `type` first, following Terraform's machine-readable UI: a `version` record first, a readable `message` on every record after it, and readers ignore types they don't know. Diagnostics, logs and `next` records go out the moment they are added; `error`, `answer` and `result` go out when the run ends.

| `type` | When | Fields |
| --- | --- | --- |
| `version` | First | `schema`, `tool` as `name@version`, or `name` without a `version` |
| `diagnostic` | Each `out.error`, `warn`, `info` or `diagnostic` | The record's fields |
| `log` | Each `out.log()` | `message` |
| `next` | Each `out.next()` | `message` (the command), `reason` |
| `error` | On a failure, before `result` | The error fields, `missing`, `rerun` |
| `answer` | At the end, before `result`, when `out.write()` set one | `message` |
| `result` | Last, at `out.end()` or `out.fail()` | `status`, `message` (the verdict), `data` (`result`; on a failure whose `result` can't be serialized, `{}`) |

## What a parser can rely on

- By default, only the document or records go to stdout. The profile's explanations and `out.debug()` lines go to stderr with `--verbose`.
- With [`stderrOnly`](/guide/api), the document or records go to stderr and readerly leaves stdout to the tool. In `json` and `jsonl`, readerly suppresses both kinds of verbose output so stderr stays parseable with the built-in renderers.
- `out.progress()` prints nothing in `json` or `jsonl`.
- No ANSI escapes, whatever `--color` or `FORCE_COLOR` say.
- No prompts and no waiting on stdin, unless the caller passes `--input @-`.
- `status` and the exit code agree: `ok` is 0 and `action_required` is 2. `failed` is 1 by default, 2 for a usage failure, or the [`exitCode`](/guide/failures#your-own-exit-codes) the tool set.

## GitHub Actions

On GitHub Actions the reader is `ci` and the format is `text`, without color or prompts. readerly also writes workflow commands to stderr, and the pull request marks each line. A workflow needs no flag:

```yaml [.github/workflows/check.yml]
- run: npx acme check
```

Next to the `text` report, the `acme check` example writes:

```text
::error title=ACME001,file=src/app.ts,line=14,col=3::Route handler reads process.env at module scope
::error title=ACME004,file=src/db.ts,line=3,col=1::Top-level await in a server entry
::warning title=ACME010,file=vite.config.ts,line=8,col=5::Alias shadows a workspace package
```

- Annotations appear only when the reader is `ci`, the provider is `github-actions` and the format is `text`. `--json` and `--format jsonl` turn them off, and no flag selects them.
- Errors become `::error`, warnings `::warning`. Infos get none. A record without a `file` becomes a command without a location.
- At most 10 errors and 10 warnings are annotated.
- A declared or strong coding agent on the runner gets the `agent` format and no annotations, the same report it gets on a laptop.

They go to stderr, so `acme check > report.txt` keeps the file clean. To write them yourself, see [`githubAnnotations`](/guide/api#readerlygithub).

## Your own format

Add a name to `formats` and give it a renderer:

```ts [check.ts]
import { createOut, type Renderer } from "readerly";

const grep: Renderer = {
  render(run) {
    if (run.failure) return { stderr: `error: ${run.failure.error.message}\n` };
    const rows = run.entries.flatMap((entry) =>
      entry.type === "diagnostic"
        ? [`${entry.diagnostic.file}: ${entry.diagnostic.severity} ${entry.diagnostic.code} ${entry.diagnostic.message}`]
        : [],
    );
    return { stdout: rows.map((row) => `${row}\n`).join("") };
  },
};

const out = createOut({ tool: "acme", command: "check", argv, formats: ["grep"], renderers: { grep } });
```

With two diagnostics, `acme check --format grep` prints:

```text
src/app.ts: error ACME001 Route handler reads process.env at module scope
vite.config.ts: warn ACME010 Alias shadows a workspace package
```

`--format grep` and `ACME_FORMAT=grep` now work, and the `--format` error lists `grep` with the built-in four. readerly still owns the exit code, the rerun command and the reader flags. `renderers` can also replace a built-in format, such as `{ json }`. A name in `formats` without a renderer makes `createOut` throw `No renderer for format grep.` The [API](/guide/api#renderers) covers `Renderer`, `RunState` and the parts around prompts.
