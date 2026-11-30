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

[Docs](https://readerly.loadsheet.dev) · [Installation](https://readerly.loadsheet.dev/guide/installation) · [Readers](https://readerly.loadsheet.dev/guide/readers) · [For agents](https://readerly.loadsheet.dev/guide/agents) · [Formats](https://readerly.loadsheet.dev/guide/formats) · [GitHub Actions](https://readerly.loadsheet.dev/integrations/github-actions)

```sh
pnpm add readerly
```

## Use

```ts
import { createOut } from "readerly";

export async function check(argv: string[]): Promise<number> {
  const out = createOut<{ files: number }>({
    tool: "acme",
    command: "check",
    argv,
    summary: (result) => (result.files === undefined ? undefined : `in ${result.files} files`),
  });
  for (const finding of await scan()) out.diagnostic(finding);
  out.set({ files: 212 });
  if (
    await out.confirm({
      name: "fix",
      flag: "--fix",
      default: false,
      message: "Apply 2 safe fixes?",
      reason: "applies 2 safe fixes",
    })
  )
    await applyFixes();
  out.next("acme explain <code>", "explains one code");
  return out.end();
}
```

You write the command once. It reports findings, asks a question and suggests what to run next, and never checks who is reading. `createOut` does that check, from the flags, the environment (`CI`, `AI_AGENT`, the markers coding agents set) and the TTY, and picks the output.

Here is that command as a person at a terminal sees it, and as a coding agent sees it:

<img src="assets/readme-demo.svg" alt="The same acme check run twice. A person at a terminal gets a red ✖ verdict, colored error and warn labels, a dim tree with the why: and fix: a finding provides, and the prompt Apply 2 safe fixes? (y/N). A coding agent gets plain lines: the verdict first, one line per finding with its fix inline when it has one, and the prompt turned into next: acme check --fix." width="100%">

- **The person** gets color, a tree with the why and fix a finding provides, and a prompt they can answer.
- **The agent** gets the verdict on line 1, one line per finding with its fix when it has one, no escape codes, and a character budget. It can't answer a prompt, so the question becomes a `next:` line with the flag that answers it.

Other readers get their own output from the same code:

| Reader                 | Output                                        |
| ---------------------- | --------------------------------------------- |
| A person at a terminal | the findings and a prompt                     |
| A coding agent         | a compact report that fits a character budget |
| GitHub Actions         | the findings, with annotations on the diff    |
| `--format json`        | one JSON document                             |
| `--format jsonl`       | one JSON record per line                      |

[test/golden](test/golden) has the exact output for each reader, and [scripts/readme-demo.ts](scripts/readme-demo.ts) draws the picture above from it.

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
