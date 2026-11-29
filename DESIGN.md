# readerly visual identity

This page covers how readerly looks: the logo, its colors, the type in its docs, and the glyphs it prints. How readerly works is in the technical spec, [docs/design/design.md](docs/design/design.md).

The rule behind all of it: one output, shaped for each reader. A person at a terminal gets color and a tree. An agent gets compact plain lines. A program gets JSON. The identity uses the marks those readers already see, so the logo, the docs and the output look like one thing.

## Logo

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/logo-mark-dark.svg">
  <img alt="The readerly mark: a dot, a stem, and two arrows leaving it at different lengths" src="assets/logo-mark.svg" width="96">
</picture>

The mark draws the `├▶ ╰▶` block that readerly prints under every diagnostic. The dot is the one result a command builds. The stem and the two branches carry it out, and the branches stop at different lengths, because each reader gets its own cut of the same output. The arrows are the only color in the mark.

The wordmark is lowercase `readerly`, drawn as one monoline stroke with round ends, at the same weight as the mark's stem. It is drawn, not set in a font, so it looks the same everywhere and needs no font file.

### Files

All files are in [assets/](assets). [scripts/brand.ts](scripts/brand.ts) writes them from one geometry, so change the script and run `node scripts/brand.ts` rather than editing an SVG by hand.

| File                                              | What it is                               | Use it for                                                                    |
| ------------------------------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------- |
| `logo.svg`, `logo-dark.svg`                       | mark and wordmark side by side           | the README header, a docs site header, slides. The default.                   |
| `logo-mark.svg`, `logo-mark-dark.svg`             | the mark alone, 32-unit grid             | avatars, a square space, anywhere the name is already written next to it      |
| `logo-mark-small.svg`, `logo-mark-small-dark.svg` | the mark redrawn on a 16-pixel grid      | anything shown at 24px or smaller                                             |
| `favicon.svg`                                     | the small mark, follows the color scheme | the browser tab of a docs site                                                |
| `wordmark.svg`, `wordmark-dark.svg`               | the wordmark alone                       | where the mark already appears nearby, such as a footer under a large mark    |
| `logo-mark-mono.svg`                              | the mark in one color, black             | print, embossing, a one-color stamp. Recolor the whole mark, never only part. |

The `-dark` files are for dark backgrounds: light ink and a brighter signal color. On GitHub, pick between them with `<picture>`, as the README does:

```html
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg" />
  <img alt="readerly" src="assets/logo.svg" height="56" />
</picture>
```

### Clear space and minimum size

- **Clear space.** Keep empty space around the logo at least as wide as the mark's dot, 1/4 of the mark's height. In the lockup that is the same as the gap between the mark and the wordmark.
- **Minimum size.** The lockup stays legible down to 20px tall. The 32-unit mark holds up to 24px. Below 24px, use `logo-mark-small.svg`, which keeps the two arrows 2px apart at 16px; the large drawing scaled down merges them.
- **README header.** 56px tall for the lockup.

### Don't

- Don't color the stem or the dot. The arrows carry the signal color, and only them.
- Don't use the status colors (red, yellow, green) in the logo. They mean something in the output: a red logo next to a red `✖` reads as an error.
- Don't swap the arrows for emoji `▶️`, add a frame or a shadow, or set `readerly` in a font beside the mark in place of the drawn wordmark.
- Don't redraw the branches at equal lengths. The different lengths are the point.

## Color

### Brand

| Token               | Light     | Dark      | Use                                                |
| ------------------- | --------- | --------- | -------------------------------------------------- |
| `--readerly-ink`    | `#16181b` | `#ecebe7` | the mark's stem and dot, the wordmark, body text   |
| `--readerly-paper`  | `#fbfaf7` | `#111315` | page background                                    |
| `--readerly-muted`  | `#5c5f64` | `#a5a49f` | secondary text, captions                           |
| `--readerly-signal` | `#0e7c86` | `#4cc9d3` | the mark's arrows, links, the one accent on a page |

The signal color is the cyan readerly prints for `info`. It is the one output color that never means trouble, so it can be the brand's color without reading as a warning. Use it sparingly: on a docs page, links and the logo's arrows are enough.

### Terminal colors

readerly prints with `node:util` `styleText` and names, not RGB values. The terminal's theme decides the real color, so the hex values below are only for rendering output in docs, screenshots and slides. All of them are 4.5:1 or more on their background, except `dim`, which is meant to recede.

| Style    | Light     | Dark      | Where readerly prints it                                                     |
| -------- | --------- | --------- | ---------------------------------------------------------------------------- |
| `red`    | `#c4302b` | `#f2685f` | the `✖` of a failed run, the `error` label, the `✖` before a failure message |
| `yellow` | `#8f5f00` | `#e3b341` | the `⚠` of a run with errors or warnings it didn't fail on, the `warn` label |
| `green`  | `#1d7a3a` | `#4ec27a` | the `✔` of a clean run                                                       |
| `cyan`   | `#0e7c86` | `#4cc9d3` | the `info` label                                                             |
| `dim`    | `#8a8d92` | `#73767b` | the tree glyphs `├▶ ╰▶`, the `… N more` line                                 |
| `bold`   | ink       | ink       | the verdict's words, a diagnostic's headline, branch labels such as `why:`   |

Color appears only in the `text` format, and only when `--color`, `FORCE_COLOR`, `NO_COLOR` and the TTY allow it, in that order. The `agent`, `json` and `jsonl` formats never print escapes. A status never depends on color alone: the glyph and the word say it too.

## Typography

readerly's docs are Markdown on GitHub and in Drop, so they use the reader's system fonts rather than loading any:

```css
--readerly-font: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
--readerly-font-mono:
  ui-monospace, "JetBrains Mono", "Cascadia Code", "SF Mono", Menlo, "DejaVu Sans Mono", monospace;
```

- Body text in the sans stack, 16px, line height 1.5, 70 characters a line at most.
- Every command, flag, env var, glyph and line of output in the mono stack. Output samples keep their exact spacing, including the three spaces before a `next:` line's reason.
- Headings in sentence case, weight 600, no color.
- The wordmark is never typed. In running text, write `readerly` in lowercase, in code formatting when it means the package.

`✖ ⚠ ✔ ▶` all have emoji forms. A docs page that shows them outside a code block sets `font-variant-emoji: text` on them, so they render as text glyphs at the text's color and not as colored emoji. In code blocks the mono stack covers them, as it covers the box-drawing `├ ╰` and the progress bar's `█ ░`.

## Glyph vocabulary

readerly uses a small set of glyphs, and each has one meaning. A tool built on readerly uses them the same way and adds no others.

| Glyph          | Means                                                                        | Printed by                                        |
| -------------- | ---------------------------------------------------------------------------- | ------------------------------------------------- |
| `✖` red        | the run failed, or the failure that stopped it                               | `text`, the verdict line and a failure's headline |
| `⚠` yellow     | the run finished with errors or warnings, or needs input (`action_required`) | `text`, the verdict line                          |
| `✔` green      | the run finished clean                                                       | `text`, the verdict line                          |
| `├▶` dim       | a branch of the line above, more follow                                      | `text`, `tree()`                                  |
| `╰▶` dim       | the last branch                                                              | `text`, `tree()`                                  |
| `… N more` dim | rows the row cap hid, with the rerun command                                 | `text`                                            |
| `hidden:`      | records the budget dropped, with the rerun command                           | `agent`, the last line                            |
| `next:`        | a command to run next, then its reason                                       | `text`, `agent`                                   |
| `?`            | a prompt waiting for an answer, on stderr                                    | `text` on a terminal only                         |
| `█ ░`          | a progress bar, on stderr                                                    | `text` on a terminal only                         |

Only a `failed` status shows `✖`, so a run a tool ends with `status: "ok"` never does, even with errors counted in its words. Any other run with errors or warnings, or one that needs input, shows `⚠`; `✔` means nothing was counted.

A tree branch reads `├▶ label: text`, with the label bold and from a short fixed set: `why`, `fix`, `see`, `missing`, `rerun`. The headline above it is bold. A branch holds one line; something longer belongs in `--full` or in the JSON.

The `hidden:` line is always the last line of agent output, and it names the counts and the commands that bring them back:

```text
hidden: 14 warn. rerun: acme check --full, or acme check --format json
```

## Output per reader

One command, the `acme check` example from [test/golden](test/golden), as each reader gets it. The golden files are the exact bytes; these samples copy them.

### A person at a terminal

Color on, prompts allowed, rows capped. The verdict comes first, then the rows with their trees, then the `next:` lines, then the prompt on stderr.

```text
✖ 2 errors, 1 warning in 212 files (0.8s)

error ACME001  src/app.ts:14:3  Route handler reads process.env at module scope
├▶ why: The value is fixed at build time
╰▶ fix: Read it inside the handler
error ACME004  src/db.ts:3:1  Top-level await in a server entry
╰▶ fix: Move the call into the plugin setup
warn  ACME010  vite.config.ts:8:5  Alias shadows a workspace package

next: acme explain <code>   (explains one code)
? Apply 2 safe fixes? (y/N)
```

`✖` is red, `error` red, `warn` yellow, the tree glyphs dim, the verdict's words and the headlines bold. Labels are padded to five characters, so `warn ` lines up with `error`.

### A coding agent

No color, no glyphs, no prompt, under an 8,000-character budget. Line 1 is the verdict, because hosts cut the middle of long output. Each diagnostic is one line, and the prompt it couldn't ask becomes a `next:` line.

```text
acme check: failed. 2 errors, 1 warning in 212 files (0.8s).
error ACME001 src/app.ts:14:3 Route handler reads process.env at module scope. fix: Read it inside the handler
error ACME004 src/db.ts:3:1 Top-level await in a server entry. fix: Move the call into the plugin setup
warn ACME010 vite.config.ts:8:5 Alias shadows a workspace package
next: acme check --fix   (applies 2 safe fixes)
next: acme explain <code>   (explains one code)
```

### GitHub Actions

The terminal's text with color off and no prompt, plus workflow commands on stderr that the runner turns into annotations on the diff:

```text
::error title=ACME001,file=src/app.ts,line=14,col=3::Route handler reads process.env at module scope
::error title=ACME004,file=src/db.ts,line=3,col=1::Top-level await in a server entry
::warning title=ACME010,file=vite.config.ts,line=8,col=5::Alias shadows a workspace package
```

### `--format json` and `--format jsonl`

No color and no glyphs. `json` is one document with `schema`, `status`, `summary`, `diagnostics`, `result` and `next`. `jsonl` streams one record per line, a `version` record first and a `result` record last. Nothing in either is styled, and a parser never meets an escape code. Visual identity stops here, on purpose.

### Showing output in docs

- Show output as it prints, in a `text` code block, never retyped or tidied.
- Show the reader it is for in the heading or caption: "A person at a terminal", not "Output".
- For a colored sample, use the terminal colors above on `--readerly-paper` dark (`#111315`), and color only what readerly colors.
- When one sample stands for several readers, show the agent output. It is the plainest and the one most likely to be read in full.
