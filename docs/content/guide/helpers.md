---
title: Color, budget, tree, GitHub, progress and prompts
description: Reference for readerly/color, readerly/budget, readerly/tree, readerly/github, readerly/progress and readerly/prompt helper exports.
navigation.order: 15
navigation.group: Reference
navigation.title: Helpers
icon: i-lucide-wrench
---

Lower-level helpers for custom renderers and standalone output.

## readerly/color

### colorDecision

```ts
function colorDecision(input: ColorInput): { enabled: boolean; why: string }
interface ColorInput { flag?: boolean; env: Env; isTTY: boolean }
```

Applies the [color rule](/guide/flags#color) and returns `{ enabled, why }`.

### colorEnabled

```ts
function colorEnabled(input: ColorInput): boolean
```

Returns `colorDecision(input).enabled`.

### createStyle

```ts
function createStyle(enabled: boolean): Style
```

Returns a browser-safe `(format, text) => string` (no Node imports). Passing `false` leaves `text` unchanged. Passing `true` emits `styleText` ANSI names (`bold`, `dim`, `red`, `bgRed`, `gray`; `"none"` is skipped) and `#rgb`/`#rrggbb` hex, throwing `TypeError` on unknown names or invalid hex.

```ts [color.ts]
import { createOut } from "readerly";

const out = createOut({ tool: "acme", command: "check", argv: process.argv.slice(2) });
import { colorDecision, createStyle } from "readerly/color";

console.log(JSON.stringify(colorDecision({ env: { FORCE_COLOR: "0" }, isTTY: true })));
// { enabled: false, why: "FORCE_COLOR=0" }

const style = createStyle(out.profile.color);
console.log(JSON.stringify(style(["bold", "red"], "error")));
console.log(style(["bold", "red"], "error"));
```

Line 3 prints in red and bold at a terminal.

```sh
node color.ts
```

```text [Output]
{"enabled":false,"why":"FORCE_COLOR=0"}
"\u001b[1m\u001b[31merror\u001b[39m\u001b[22m"
error
```

## readerly/budget

### DEFAULT_REPORT_BUDGET

```ts
const DEFAULT_REPORT_BUDGET = 8000
```

Default `agent` character budget.

### planBudget

```ts
function planBudget(fixed: number, groups: readonly BudgetGroup[], maxChars: number): BudgetUnit[]
interface BudgetGroup { tier: number; header: number; rows: number[]; detail: number }
```

Returns `BudgetUnit[]` fitting in `maxChars` characters after `fixed` (head and footer). Each group measures `header`, each entry in `rows`, and extra `detail` in characters. Lower `tier` plans first; once all rows fit, `detail` enters whole groups that fit.

### planGroups

```ts
function planGroups<Group extends BudgetGroup>(fixed: number, groups: readonly Group[], maxChars: number): PlannedGroup<Group>[]
```

Returns `{ group, shown }[]` in input order.

### shownGroups

```ts
function shownGroups(groups: readonly BudgetGroup[], units: readonly BudgetUnit[]): GroupShown[]
```

Returns `{ header, rows, detail }[]`.

### hiddenCounts

```ts
function hiddenCounts(groups: readonly BudgetGroup[], shown: readonly GroupShown[]): BudgetHidden
```

Returns omitted `{ groups, rows, detail }`.

### hasHidden

```ts
function hasHidden(hidden: BudgetHidden): boolean
```

Returns whether anything was omitted.

```ts [plan.ts]
import { hasHidden, hiddenCounts, planBudget, shownGroups, type BudgetGroup } from "readerly/budget";

const groups: BudgetGroup[] = [
  { tier: 1, header: 40, rows: [60, 60, 60], detail: 120 },
  { tier: 2, header: 40, rows: [50, 50], detail: 80 },
];
const shown = shownGroups(groups, planBudget(20, groups, 300));
const hidden = hiddenCounts(groups, shown);
console.log(JSON.stringify(shown));
console.log(JSON.stringify(hidden), hasHidden(hidden));
```

```sh
node plan.ts
```

```text [Output]
[{"header":true,"rows":3,"detail":false},{"header":false,"rows":0,"detail":false}]
{"groups":1,"rows":2,"detail":5} true
```

## readerly/tree

### tree

```ts
function tree(headline: string, branches: ReadonlyArray<readonly [label: string, text: string]>, style?: Style): string
```

Returns `headline` with `├▶` and `╰▶` branches and no trailing newline. Passing `createStyle(true)` makes headline and labels bold and glyphs dim.

```ts [explain.ts]
import { tree } from "readerly/tree";

console.log(
  tree("ACME001 Route handler reads process.env", [
    ["why", "The value is fixed at build time"],
    ["fix", "Read it inside the handler"],
  ]),
);
```

```sh
node explain.ts
```

```text [Output]
ACME001 Route handler reads process.env
├▶ why: The value is fixed at build time
╰▶ fix: Read it inside the handler
```

## readerly/github

### githubAnnotations

```ts
function githubAnnotations(list: readonly DiagnosticRecord[], cap?: number): string
```

Returns workflow commands without printing (`cap` defaults to `10` errors and `10` warnings; [Formats](/guide/formats#github-actions)). Single-line ranges add `endLine` and `endColumn`; multi-line ranges add `line` and `endLine` only; `docs` appends after `%0A`. Messages escape `%`, `\r`, `\n`; properties also escape `:`, `,`.

```ts [annotate.ts]
import { githubAnnotations } from "readerly/github";

process.stderr.write(
  githubAnnotations([
    {
      severity: "error",
      code: "ACME020",
      message: "Port 3000:3001 is taken, 100% of the time",
      docs: "https://acme.dev/codes/ACME020",
      file: "src/a,b.ts",
      line: 2,
      column: 7,
    },
    { severity: "warn", code: "ACME021", message: "No file, still annotated" },
  ]),
);
```

```sh
node annotate.ts
```

<!-- prettier-ignore -->
```text [Output]
::error title=ACME020,file=src/a%2Cb.ts,line=2,col=7::Port 3000:3001 is taken, 100%25 of the time%0Ahttps://acme.dev/codes/ACME020
::warning title=ACME021::No file, still annotated
```

## readerly/progress

### createProgress

```ts
function createProgress(label: string, options?: ProgressOptions): Progress
```

Targets stderr after 2 seconds unless stopped (ignores format and `--quiet`); returns `{ update, stop }`.

| Option or rule | Default / behavior |
| --- | --- |
| `stderr`, `now` | `process.stderr` (`isTTY` picks bar or plain lines), `Date.now` (ms). |
| `shortLabel`, `intro`, `unit` | `label`, none (one-time line off TTY), `"files"`. |
| Idle / `stop` | Prints `label` alone after 2s without `update`; `update` after `stop` is ignored. |
| Narrow TTY / time / counts | 30-char bar falls back to `label: status`, `shortLabel: status`, `shortLabel: percent`, status; ETA (`~8s`, `~2m 05s`) after 1s; `en-US` separators. |

## readerly/prompt

### canPrompt

```ts
function canPrompt(detection: Detection): boolean
```

True only for `terminal` with TTY stdin and stderr, ignoring format and `--no-input`.

### ask and confirm

```ts
function ask(spec: AskSpec): Promise<string>
function confirm(spec: ConfirmSpec): Promise<boolean>
```

Prompt only with prompt-capable `detection`, `profile.interactive` and `text`; throw `FailureError` (exit `2`) on bad or missing values. For `ask`, `--input` numbers and booleans stringify while other non-strings fail. Direct calls supply `rerun` themselves; `out.ask` inserts `<flag> <name>` before `--` when given a flag. `createOut` supplies `profile`, `input`, `flush`, `onDefault` and `io` for both question types.

| Spec field | Applies to | Meaning |
| --- | --- | --- |
| `name`, `message`, `profile` | Both (required) | `--input`/`missing` key, prompt text and `Profile`. |
| `flag`, `env`, `input`, `io` | Both | Flag, env var, parsed `--input` object and `Io`. |
| `code`, `required`, `rerun` | Both | Custom `action_required` code, message (default `<flag>` or `<name> is required.`) and rerun. |
| `flush`, `onDefault` | Both | Runs before prompting, or when a default answers without asking. |
| `value`, `default`, `choices` | `AskSpec` | Parsed string, default and allowed choices. |
| `value`, `default`, `requireExact`, `reason` | `ConfirmSpec` | Parsed boolean/name, default, exact name and `next:` reason. |

### readInput

```ts
function readInput(source: string | undefined, io?: Partial<Io>): Promise<Record<string, unknown> | undefined>
```

Parses inline JSON, `@file` or `@-` (`undefined` if `source` is `undefined`); throws a `usage` `FailureError` on bad input.
