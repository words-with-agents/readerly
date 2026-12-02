<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg" />
    <img alt="readerly" src="assets/logo.svg" height="56" />
  </picture>
</h1>

[![npm version](https://comark-ui.onmax.me/badge.svg?source=npm-version&package=readerly&label=readerly&icon=npm)](https://www.npmjs.com/package/readerly)
[![npm downloads](https://comark-ui.onmax.me/badge.svg?source=npm-downloads&package=readerly&period=month&icon=npm)](https://www.npmjs.com/package/readerly)
[![CI](https://comark-ui.onmax.me/badge.svg?source=github-actions&repository=words-with-agents%2Freaderly&workflow=ci.yml&icon=github)](https://github.com/words-with-agents/readerly/actions/workflows/ci.yml)
[![license: MIT](https://comark-ui.onmax.me/badge.svg?label=license&value=MIT)](./LICENSE)
[![docs](https://comark-ui.onmax.me/badge.svg?label=docs&value=readerly.loadsheet.dev)](https://readerly.loadsheet.dev)

Reader-aware output for CLIs. `readerly` works out who is reading a command's output: a person at a terminal, a coding agent, CI, a pipe, or a program that asked for JSON. It then shapes the output, and the input the command accepts, for that reader.

It is at 0.x, so the API can still change between minor versions.

[Docs](https://readerly.loadsheet.dev) · [Installation](https://readerly.loadsheet.dev/guide/installation) · [Readers](https://readerly.loadsheet.dev/guide/readers) · [For agents](https://readerly.loadsheet.dev/guide/agents) · [Formats](https://readerly.loadsheet.dev/guide/formats) · [GitHub Actions](https://readerly.loadsheet.dev/guide/formats#github-actions)

```sh
pnpm add readerly
```

## Use

```ts
import { parseArgs } from "node:util";
import { createOut } from "readerly";

const argv = process.argv.slice(2);
const out = createOut({
  tool: "acme",
  command: "check",
  argv,
  summary: () => "in 212 files (0.8s)",
});

out.error({
  code: "ACME001",
  message: "Route handler reads process.env at module scope",
  file: "src/app.ts",
  line: 14,
  column: 3,
  why: "The value is fixed at build time",
  fix: "Read it inside the handler",
});
out.error({
  code: "ACME004",
  message: "Top-level await in a server entry",
  file: "src/db.ts",
  line: 3,
  column: 1,
  fix: "Move the call into the plugin setup",
});
out.warn({
  code: "ACME010",
  message: "Alias shadows a workspace package",
  file: "vite.config.ts",
  line: 8,
  column: 5,
});

try {
  // With no answer supplied, a person gets a prompt; an agent gets a --fix suggestion.
  const fix = await out.confirm({
    name: "fix",
    flag: "--fix",
    value: parseArgs({ args: argv, strict: false }).values.fix,
    default: false,
    message: "Apply 2 safe fixes?",
    reason: "applies 2 safe fixes",
  });
  if (fix) await applyFixes(); // your own code
  out.next("acme explain <code>", "explains one code");
  process.exitCode = out.end();
} catch (error) {
  process.exitCode = out.fail(error);
}
```

You write the command once, without checking who runs it. `createOut` detects the reader from the flags, the TTY, and the environment, including `CI`, `AI_AGENT`, and the variables coding agents set. It then formats the output to match.

Here is that command as a person at a terminal, a coding agent and GitHub Actions see it.

**A person at a terminal**

```text
$ acme check
✖ 2 errors, 1 warning in 212 files (0.8s)

error ACME001  src/app.ts:14:3  Route handler reads process.env at module scope
├▶ why: The value is fixed at build time
╰▶ fix: Read it inside the handler
error ACME004  src/db.ts:3:1  Top-level await in a server entry
╰▶ fix: Move the call into the plugin setup
warn  ACME010  vite.config.ts:8:5  Alias shadows a workspace package
? Apply 2 safe fixes? (y/N) n

next: acme explain <code>   (explains one code)
```

**A coding agent**

```text
$ acme check
acme check: failed. 2 errors, 1 warning in 212 files (0.8s).
error ACME001 src/app.ts:14:3 Route handler reads process.env at module scope. fix: Read it inside the handler
error ACME004 src/db.ts:3:1 Top-level await in a server entry. fix: Move the call into the plugin setup
warn ACME010 vite.config.ts:8:5 Alias shadows a workspace package
next: acme check --fix   (applies 2 safe fixes)
next: acme explain <code>   (explains one code)
```

**GitHub Actions**

```text
::error title=ACME001,file=src/app.ts,line=14,col=3::Route handler reads process.env at module scope
::error title=ACME004,file=src/db.ts,line=3,col=1::Top-level await in a server entry
::warning title=ACME010,file=vite.config.ts,line=8,col=5::Alias shadows a workspace package
```

- **The person** gets color, a tree with the why and fix a finding provides, and a prompt they can answer.
- **The agent** gets the verdict on line 1, one line per finding with its fix when it has one, no escape codes, and a character budget. It can't answer a prompt, so the question becomes a `next:` line with the flag that answers it.
- **GitHub Actions** gets the same findings in the log, and one `::error` or `::warning` line per finding. GitHub turns those into check annotations and can show them inline when the reported line is part of the pull request diff.

Here's an inline annotation from the same `check.ts` running in [readerly-demo](https://github.com/words-with-agents/readerly-demo/pull/1/files):

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/github-annotation-dark.png" />
  <img alt="GitHub shows ACME004, Top-level await in a server entry, as a check failure from GitHub Actions under line 3 of src/db.ts in the pull request diff." src="assets/github-annotation.png" width="642" />
</picture>

Other readers get their own output from the same code:

| Reader           | Output                   |
| ---------------- | ------------------------ |
| `--format json`  | one JSON document        |
| `--format jsonl` | one JSON record per line |

[test/golden](test/golden) has the exact output for each reader, and a test checks the samples above against it.

The layers below `createOut` work on their own as subpath exports:

- `readerly/detect`, `readerly/profile` and `readerly/color`;
- `readerly/budget`, `readerly/github`, `readerly/progress`, `readerly/prompt`, `readerly/envelope`, `readerly/tree` and `readerly/nostics`.

### Your own renderer

`renderers` replaces the renderer for one format, and `render` replaces the rendering of every format. A renderer is pure: `render(run, ctx)` returns `{ stdout?, stderr? }` and `createOut` does the writing. [test/golden-tools.test.ts](test/golden-tools.test.ts) uses this to reproduce fleet's `--json` documents and glosslint's findings tree byte for byte.

### Recipe: Markdown answers with @comark/ansi

readerly doesn't render Markdown, and it has no dependencies. When a command's answer is Markdown, such as an `explain` page, you can render it with [@comark/ansi](https://www.npmjs.com/package/@comark/ansi) for a person and pass it as is to everyone else:

```ts
import { renderAnsi } from "@comark/ansi";

const page = await explain(code); // Markdown
out.write(
  out.profile.format === "text" ? await renderAnsi(page, { colors: out.profile.color }) : page, // agents read Markdown as it is; json and jsonl carry it as `answer`
);
return out.end();
```

`renderAnsi` is async, so it runs before `out.write`, not inside a renderer. `out.profile.color` already follows `--color`, `FORCE_COLOR`, `NO_COLOR` and the TTY.

## Develop

```sh
pnpm install
pnpm build      # tsdown + publint into dist/
pnpm check      # vp fmt --check, vp lint, tsrs --noEmit
pnpm test       # vp test
pnpm smoke      # after build: every export loads and its types resolve
```
