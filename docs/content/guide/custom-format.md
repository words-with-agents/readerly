---
title: Add your own format
description: Add a custom output format or replace a built-in renderer with formats, renderers, RunState, RenderContext and failureCode.
navigation.order: 8
navigation.group: Go further
icon: i-lucide-sliders-horizontal
---

A **renderer** turns run state into a **chunk** (`{ stdout?, stderr? }`) for one format. Pass custom names in `formats` and implementations in `renderers`; readerly still owns exit codes, reruns and reader flags.

## Register a `grep` format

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

const argv = process.argv.slice(2);
const out = createOut({ tool: "acme", command: "check", argv, formats: ["grep"], renderers: { grep } });
out.error({ code: "ACME001", message: "Route handler reads process.env at module scope", file: "src/app.ts", line: 14 });
out.warn({ code: "ACME010", message: "Alias shadows a workspace package", file: "vite.config.ts", line: 8 });
process.exitCode = out.end();
```

Both `--format grep` and `ACME_FORMAT=grep` now pick `grep`, and bad `--format` errors list it.

```sh
node check.ts --format grep
```

```text [Output]
src/app.ts: error ACME001 Route handler reads process.env at module scope
vite.config.ts: warn ACME010 Alias shadows a workspace package
```

Passing a built-in name in `renderers` replaces it (`{ json }`), while `render` replaces every format and wins over `renderers`. A format in `formats` without a renderer throws `No renderer for format grep.` only when picked.

## The `Renderer` interface

```ts
interface Chunk {
  stdout?: string;
  stderr?: string;
}

interface Renderer<Result extends object = object> {
  entry?(entry: Entry, run: RunState<Result>, ctx: RenderContext): Chunk | undefined;
  render(run: RunState<Result>, ctx: RenderContext): Chunk;
}
```

Renderers are synchronous and never write directly; readerly writes `stdout`, then `stderr`. Optional `entry` runs per item (`undefined` defers); `render` runs before prompts, at `out.end()` and at `out.fail()`.

| Field | Holds |
| --- | --- |
| `RunState.tool`, `command`, `version`, `schema` | Values passed to `createOut`. |
| `RunState.rerun` | Tool and command plus shell-quoted `rest` arguments. |
| `RunState.entries`, `counts`, `result` | Entries in order, `{ error, warn, info }`, and `out.set()` data. |
| `RunState.status`, `summary`, `failure`, `answer` | Verdict fields, failure from `out.fail()` or a rejected reader flag, and `out.write()` text. |
| `RunState.part`, `before` | `"whole"`, `"head"` or `"tail"`, and prior `{ counts, status, summary }`. |
| `RenderContext.profile`, `style`, `maxRows` | Profile, color-gated `Style`, and row cap (`Infinity` off terminal `text` or under `--full`). |
| `Chunk.stdout`, `stderr` | Strings for readerly to write. |

A **part** splits output around prompts: `"whole"` without prompts, `"head"` before the first prompt, and `"tail"` before later prompts with new items and at `out.end()`. In a `"tail"`, `entries` holds only new items while `counts` covers all diagnostics, so `text` repeats the verdict only when `before` changed. Built-in `json` never sees `"head"` because prompts only run on `text`.

Call `failureCode(run.failure.error)` to omit `code` when `message` starts with `<code>:`.

## Next

- [Formats](/guide/formats), built-in formats
- [API](/guide/api#createout), `createOut` options
- [Helpers](/guide/helpers), `tree`, `createStyle` and `githubAnnotations`
