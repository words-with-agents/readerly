# Structure of the docs

Each page under `docs/content/` has one job and a budget. Keep a page to both when you edit it, and add a row here before you add a page.

## The reader

A developer who writes a CLI in Node.js, or the coding agent that writes it for them, opens these docs with a tool that already prints with `console.log`. In the first hour they want one file that runs and prints differently for a person, an agent and `--json`, and then to pass their own parser's flags through. In the first week they report diagnostics, stop with the right exit code, ask for input an agent can answer, and write one test per reader. After that they come back only to look up an option, a flag or a JSON field.

## Pages

Budget is the page's prose words, outside code blocks and tables. A quick start or a guide shows its first code within 150 words. A fact is stated on one page, and the other pages link to it. Output on a page is output of a real run of a file the page shows.

Site total: at most 6,700 words of prose and tables. Code blocks and output are outside it. A new row or sentence takes the place of one that leaves.

Every page lives in `guide/`, so the sidebar is one section with five groups, set by `navigation.group` and in this order: Get started, Build a command, Go further, Concepts, Reference. A page keeps its path: the repository allows no redirect, so a moved page is a dead link for whoever holds the old one. That is why the reference pages sit in `guide/` beside `guide/api.md`, whose address the README and the "API" link of the site header point to.

| Page | Kind | Group | Title | Budget | Holds |
| --- | --- | --- | --- | --- | --- |
| `index.md` | home | | One output, shaped for each reader | 76 | The hero: H1, lead, install tabs with the agent prompt, the three slots (`#code`, `#agent`, `#person`) and the live demo. The `#code` slot is the `## Use` example of `README.md`, word for word; `test/readme.test.ts` compares the two and runs the example. |
| `guide/index.md` | entry | Get started | Introduction | 150 | What readerly does in one sentence, the 6-line `check.ts` with its output for a person and an agent, one table of reader, format and what each gets, and three "use something else when" bullets. Defines reader, format and coding agent. |
| `guide/installation.md` | quick start | Get started | Quick start | 240 | What you need (readerly runs on Node 22.12 or later and is ESM only, so `"type": "module"`; `node count.ts` with no flag needs Node 22.18 or later), install, write `count.ts`, run it as a person, as a coding agent and with `--json`, and one sentence on why the agent's run shows the answer in place of the diagnostic. One prompt to paste into an agent. Three next links. |
| `guide/flags.md` | guide | Build a command | Wire the reader flags | 260 | One `cli.ts` that passes `readerFlags(argv).rest` to `parseArgs`, the table of flags and `<TOOL>_FORMAT`, how the scan stops, a bad reader flag and a bad flag of your own, the color precedence, `--quiet` and `--verbose`. |
| `guide/diagnostics.md` | guide | Build a command | Report diagnostics | 280 | The record and its fields, `out.error`, `out.warn`, `out.info`, the row cap and `--full`, the verdict and your own verdict. |
| `guide/failures.md` | guide | Build a command | Stop with a failure and an exit code | 280 | The exit codes, `FailureError` and the failure kinds, `action_required` with `missing` and `rerun`, a thrown `Error` and what is kept of a nostics or evlog error, your own exit code, and the JSON error on stdout. |
| `guide/prompts.md` | guide | Build a command | Ask for input | 300 | `out.ask` and `out.confirm`, who gets a prompt, the flag, the environment variable and `--input`, `--yes` and `--no-input`, and `requireExact`. |
| `guide/testing.md` | guide | Go further | Test each reader | 250 | A command that takes its `Io`, a fake `Io`, one test per reader, golden files, and the passing run. |
| `guide/custom-format.md` | guide | Go further | Add your own format | 200 | A `grep` format from `formats` and `renderers`, the `Renderer` signature and its three parts, one table of `RunState`, `RenderContext` and `Chunk`, and `failureCode`. |
| `guide/recipes.md` | guide | Go further | Use with other libraries | 260 | The wiring for cac, Markdown answers, a progress bar, nostics with the logger that prints the level, and consola, each with one run. The functions themselves are on `guide/integrations.md`. |
| `guide/readers.md` | concept | Concepts | Readers | 220 | The four readers, `detect.ts`, the detection order as a table of seven rows with the `reason` each gives, strong and weak markers, an agent inside CI, and the opt-out. Defines harness and marker. |
| `guide/agents.md` | concept | Concepts | Coding agents | 300 | What an agent gets and why, the 8,000-character budget, the order that survives a cut, the `hidden:` footer, `--max-chars` and `--full`. |
| `guide/formats.md` | concept | Concepts | Formats | 220 | The four formats, how one is picked (flag, environment variable, reader), one run in `text` and in `agent`, and what GitHub Actions gets. |
| `guide/api.md` | reference | Reference | API: createOut and subpaths | 200 | `createOut(options)` with one table of options, `Out` with one table of members (what each takes, returns and prints), the table of the 13 subpath exports with the page that documents each, the helpers only the root exports (`processIo`, `countsText`, `verdictWord`, `withFlag`, `failureCode`), and the shared types. Defines subpath. |
| `guide/detect.md` | reference | Reference | Detection and profile | 200 | `detect`, `Detection`, `AgentInfo`, the harness table, how `AI_AGENT` is parsed, `ciName` and the CI providers, `resolveProfile`, `Profile`, `readerFlags`, `formatEnvName`. |
| `guide/helpers.md` | reference | Reference | Color, budget, tree, GitHub, progress and prompts | 270 | `readerly/color`, `readerly/budget`, `readerly/tree`, `readerly/github`, `readerly/progress` and `readerly/prompt`: one heading per export, the same fields under each. |
| `guide/json.md` | reference | Reference | JSON document and JSON Lines | 150 | The fields of the document, the record types of the stream (a "JSONL record" on this page), what a parser can rely on, the failure document, the `action_required` document, and `readerly/envelope`. |
| `guide/integrations.md` | reference | Reference | nostics and consola | 240 | `readerly/nostics` (`fromNostics` with its table of which field goes where, `nosticsReporter`, `nosticsFormatter`) and `readerly/consola` (`consolaReporter`, `consolaCollector`). The runs are on `guide/recipes.md`. |
| `guide/troubleshooting.md` | reference | Reference | Troubleshooting | 250 | Six entries of a symptom or a literal message, each with the cause and the fix: `Error: No renderer for format grep.`, a person who gets the agent's lines, a prompt that does not appear, a reader flag that is ignored, `ACME_FORMAT` without effect, and no annotations on GitHub Actions. |

## What the docs leave out

| Kind of fact | Why |
| --- | --- |
| A second copy of a fact | Each fact has one page and the others link to it. |
| Pointers to source files, tests and where a registry row was checked | A user cannot call a file path. The page states the behavior. |
| Why a number or a shape was chosen | `design/design.md` holds it. The docs state what the code does. |
| How the agent renderer plans a cut | The reader sees the result, and no option changes the steps. |
| Error messages that state their own fix | The reader has the message. One sample per page shows the shape. |
| Claims no code backs | They cannot be checked against the code or a run. |
| Layout and timing that an output block shows | The block carries it. |
| Edge cases nobody looks up | A `--max-chars` over 2^53, an empty `ACME_FORMAT`. |
| Package plumbing and contributor facts | The bundler reads the first, and `AGENTS.md` holds the second. |
| A second output block that prints the same lines as one on the page | One run per behavior. A block comes from a file the page shows. |
