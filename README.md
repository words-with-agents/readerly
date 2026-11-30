<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg" />
    <img alt="readerly" src="assets/logo.svg" height="56" />
  </picture>
</h1>

Reader-aware output for CLIs. `readerly` works out who is reading a command's output: a person at a terminal, a coding agent, CI, a pipe, or a program that asked for JSON. It then shapes the output, and the input the command accepts, for that reader.

It is at 0.x, so the API can still change between minor versions. The design is in [docs/design/design.md](docs/design/design.md), and the logo, colors and glyphs are in [DESIGN.md](DESIGN.md).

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

The same command prints, depending on who reads it:

| Reader                 | Output                                        |
| ---------------------- | --------------------------------------------- |
| A person at a terminal | the findings and a prompt                     |
| GitHub Actions         | the findings, with annotations                |
| A coding agent         | a compact report that fits a character budget |
| `--format json`        | one JSON document                             |
| `--format jsonl`       | one JSON record per line                      |

[test/golden](test/golden) has the exact output for each reader.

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
