---
title: Formats
description: Compare readerly's text, agent, json and jsonl formats, see how format precedence works, and emit GitHub Actions annotations.
navigation.order: 12
navigation.group: Concepts
icon: i-lucide-file-text
---

readerly picks one format per run from four built-ins, and a tool can [add its own](/guide/custom-format).

| Format | Picked for | Color | Writes |
| --- | --- | --- | --- |
| `text` | `terminal`, `ci`, `pipe` | Per the [color rule](/guide/flags#color) | Findings on stdout; prompts, progress, annotations and failures on stderr |
| `agent` | `agent` | Never | Verdict, rows, `next:` and failures on stdout under a [budget](/guide/agents#budget) |
| `json` | `--format json` or `--json` | Never | One [JSON document](/guide/json) on stdout, also on failure |
| `jsonl` | `--format jsonl` | Never | One [JSONL record](/guide/json#the-jsonl-stream) per line on stdout as entries happen |

## How a format is picked

The `resolveProfile()` call uses the first source set.

1. `--format <name>`.
2. `--json` (same as `--format json`; `--format` wins if both appear).
3. `<TOOL>_FORMAT` (`tool` uppercased, non-alphanumerics replaced by `_`). Unknown values fall through to detection (`--verbose` notes them).
4. Detection: `agent` for an `agent` [reader](/guide/readers), else `text`.

Changing the format never changes the reader. Passing `--format text` under an agent still disables prompts.

## One command in `text` and `agent`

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

```sh
node sizes.ts --format text
```

```text [Output]
core   48210 bytes
cli    12044 bytes
docs  310772 bytes
✖ 1 error, 1 warning

error ACME031  packages/cli/package.json:1:1  cli has no license field
├▶ why: npm publish warns without it
╰▶ fix: Add "license": "MIT"
warn  ACME030  packages/docs/package.json  docs is over 300 kB
╰▶ fix: Move the images out of the package

next: acme sizes --why docs   (lists the largest files)
```

```sh
node sizes.ts --format agent
```

```text [Output]
acme sizes: failed. 1 error, 1 warning.
error ACME031 packages/cli/package.json:1:1 cli has no license field. fix: Add "license": "MIT"
warn ACME030 packages/docs/package.json docs is over 300 kB. fix: Move the images out of the package
core   48210 bytes
cli    12044 bytes
docs  310772 bytes
next: acme sizes --why docs   (lists the largest files)
```

## GitHub Actions

On GitHub Actions, an **annotation** (`::error` or `::warning`) marks a pull request line. Reader is `ci`, format is `text`, prompts are off, and color stays off unless `--color` or `FORCE_COLOR` sets it. Workflows need no flag (`- run: npx acme check`).

Stderr prints these annotations.

```sh
CI=true GITHUB_ACTIONS=true node sizes.ts
```

<!-- prettier-ignore -->
```text [Output]
::warning title=ACME030,file=packages/docs/package.json::docs is over 300 kB
::error title=ACME031,file=packages/cli/package.json,line=1,col=1::cli has no license field%0Ahttps://acme.dev/codes/ACME031
```

Annotations print only for `ci` on `github-actions` in `text`. Passing `--json`, `--format jsonl` or running a strong or declared agent disables them; no flag enables them. Errors become `::error`, warnings `::warning`, infos get none, records without `file` omit location, and at most 10 errors and 10 warnings print on stderr so redirected stdout stays clean.

## Related

- [JSON document and JSON Lines](/guide/json), `json` and `jsonl` schema
- [Add your own format](/guide/custom-format), custom renderers
- [Helpers](/guide/helpers#readerlygithub), `githubAnnotations`
- [API](/guide/api#createout), `stderrOnly`
