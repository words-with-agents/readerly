---
title: Build readerly, all three layers in one private package
status: Design v3, build in progress
date: 2026-11-29
tags: [readerly, agents, cli, loadsheet, vite-doctor, vitehub]
resources:
  - url: https://drop.vitehub.dev/d/e7k18fefv4kc/loadsheet-cli-output
    title: loadsheet CLI output (comment 2)
---

Build one zero-dependency TypeScript package, `readerly` in the private `loadsheet/readerly` repository, that works out who runs a command (a person, an agent, CI or a pipe), turns that into a profile (format, color, prompts, budget), and gives every CLI the same small parts to answer that reader. The build delivers all three layers at once, detection, the parts moved out of vite-doctor, and the `console` replacement `createOut`, before any consumer migrates. Migrating vite-doctor, loadsheet, fleet, glosslint and ViteHub is the next task; that is what fixes loadsheet's missing agent output and ViteHub's prompt hang.

Fable 5.2 reviewed the first version of this page and made the calls on the name, the scope and five contract fixes; the changes are listed under "How I checked".

> [!IMPORTANT]
> **Your call:** take my recommendation on all three decisions in the table below (D1, D2 and D5)?

> [!NOTE]
> The npm name `readerly` is being claimed in a separate step, with a trusted publisher. Until Maxi decides to publish, the package stays `"private": true` and nothing goes to npm.

| # | Decision | Recommend |
| --- | --- | --- |
| D1 | Name and home | :badge[readerly, private repo loadsheet/readerly]{color="success"} |
| D2 | Default format for agents | :badge[Compact text; Doctor keeps JSON agent/v3]{color="success"} |
| D5 | Which model is running | :badge[Not in readerly; @loadsheet/harnesses owns it]{color="warning"} |

::accordion
:::accordion-item{label="D1 · Name and home" icon="lucide:package"}
- **Recommend:** unscoped `readerly`, in the private repository `loadsheet/readerly`, MIT, ESM only, one package with subpath exports, `"private": true` until Maxi decides to publish.
- **Why the loadsheet org:** three of the five CLIs live there (vite-doctor, loadsheet, fleet), and the org's subject is coding agents.
- **Why not inside `loadsheet/loadsheet`:** that repository releases every public package at one shared version (`AGENTS.md:45`), so readerly would get a version bump on every loadsheet release.
- **ViteHub depending on a loadsheet package:** no problem. `@vite-hub/cli` already ships `nostics` from another org, and vite-doctor already depends on `@loadsheet/mcp`.
:::
:::accordion-item{label="D2 · Default format for agents" icon="lucide:bot"}
- **Recommend:** new tools default to compact budgeted text for agents. vite-doctor keeps its JSON `vite-doctor.agent/v3` (`src/core/reports.ts:675`).
- **Why:** Bun, Vitest and oxlint send compact text. Vercel sends human text, Google Workspace CLI sends JSON. Nobody has measured text against JSON for CLI diagnostics, so the records stay the same and only the renderer would change.
- **Before merging the two:** a small eval on real fix tasks, Doctor's JSON against compact text.
:::
:::accordion-item{label="D5 · Model detection" icon="lucide:cpu"}
- **Recommend:** readerly reports the harness id, version, session id and effort. Finding the model moves to `@loadsheet/harnesses`, as a lookup by session id, when a tool needs it.
- **Why:** no harness exports the model, so it has to come from the transcript, and `@loadsheet/harnesses` already parses the model from Claude and Codex transcripts (`claude-code-transcripts.ts`, `codex-transcripts.ts`). A second parser of the same undocumented formats would drift, and no tool in the migration uses the model yet.
:::
::

## Why now: the same rules, copied and different

Each bar counts copies of one rule across vite-doctor, loadsheet, fleet, glosslint and the ViteHub CLI; nothing is shared as code today, and loadsheet never copied Doctor's agent runtime.

::chart{type="bar" horizontal labels title="Copies of the same rule across the five CLIs"}
| rule | copies |
| --- | --: |
| Prompt gate (can we ask?) | 6 |
| why/fix tree block | 4 |
| Error type with why and fix | 4 |
| Color on or off | 3 |
| Is --json set, before parsing | 3 |
| Exit 2 for a usage error | 3 |
| Machine error document | 2 |
:::annotation{at="Prompt gate (can we ask?)" mark="box" color="amber" side="right"}
All six hang under Gemini CLI and Cline, which run commands in a real TTY.
:::
::

- **Color:** three rules give three answers. loadsheet lets `FORCE_COLOR` beat `NO_COLOR` (`main.ts:253-261`), glosslint ignores `FORCE_COLOR` (`cli.ts:667`), Doctor goes through picocolors.
- **Exit 2:** means "usage error" in three tools and "input needed" in ViteHub.
- **Your comment on the loadsheet output drop:** loadsheet has no agent detection, so agents get the human summary.

## Your headers idea, mapped

The idea maps cleanly; only the transport differs, since a CLI has env vars and flags where HTTP has headers.

| HTTP | Here |
| --- | --- |
| `User-Agent` | `AI_AGENT` plus harness markers, read into `Detection` |
| `Accept` | `--format`, then `<TOOL>_FORMAT` |
| Server defaults | the profile detection fills when nobody asked |
| `Content-Type` | the `schema` field, the jsonl `version` record |
| `Range`, `Link: rel=next` | the budget, `--full`, the footer's rerun command |

## Who is reading: detection order

The first match wins. Strong markers exist only while a model runs the command; weak ones can sit in a human shell, so they count only when stdout is not a TTY and this is not CI. A `--format` flag picks the format but never skips this: `--format text` under Gemini CLI still must not prompt.

```mermaid
flowchart TB
  s1["1 · caller override: detect({ agent })"] -->|not set| s2["2 · AI_AGENT"]
  s2 -->|"0, false, off, empty: skip markers"| s4
  s2 -->|"any other value"| agent(["agent · declared"])
  s2 -->|unset| s3["3 · strong markers"]
  s3 -->|match| agentS(["agent · strong"])
  s3 -->|none| s4["4 · CI"]
  s4 -->|yes| ci(["ci"])
  s4 -->|no| s5["5 · weak markers, only if stdout is not a TTY"]
  s5 -->|match| agentW(["agent · weak"])
  s5 -->|none| s6{"6 · stdout.isTTY"}
  s6 -->|yes| term(["terminal"])
  s6 -->|no| pipe(["pipe"])
```

`detect()` is synchronous, writes nothing, and reads `process.env` on every call, never at import: the Doctor process swaps env between runs (`agent-runtime.ts:55-60`), so std-env's import-time values break it. `AI_AGENT=0` is the opt-out for a human shell that inherited an agent's variables, such as a tmux session an agent opened.

| Harness | Strong marker | Runs commands in |
| --- | --- | --- |
| Claude Code 2.1 | `CLAUDECODE`, `AI_AGENT=claude-code_…_agent` | :badge[pipe]{color="success"} |
| Codex 0.172 | `CODEX_THREAD_ID`, `CODEX_SANDBOX`, `CODEX_CI` | :badge[pipe]{color="success"} |
| Gemini CLI | `GEMINI_CLI` | :badge[real TTY]{color="warning"} |
| Cline | `CLINE_ACTIVE` | :badge[real TTY]{color="warning"} |
| VS Code Copilot agent | `AI_AGENT=github_copilot_vscode_agent` | :badge[TTY, likely]{color="neutral"} |
| OpenCode | `OPENCODE`, `AI_AGENT` | :badge[pipe]{color="success"} |
| Cursor CLI | `CURSOR_AGENT` | :badge[pipe]{color="success"} |
| Cursor IDE agent | `CURSOR_EXTENSION_HOST_ROLE=agent-exec` | :badge[pipe]{color="neutral"} |

Weak markers include `CURSOR_TRACE_ID` (also set in a human Cursor terminal), `AGENT`, `REPL_ID` and `TERM_PROGRAM=kiro`. Checking every strong row before any weak row fixes the case where detect-agent reports Codex inside a Cursor terminal as Cursor. The registry is data, one row per harness, with the same ids as the `@loadsheet/harnesses` adapters: claude-code, codex, cursor, gemini, grok, kiro, opencode, pi and t3-code. Grok and Pi have no confirmed marker yet; see "Not verified" below. Amp, Goose, Augment, Windsurf, Replit, Devin and Jules are in the research table.

## One command, five readers

The command writes records once; the profile picks the renderer. "Pretty" is `text` with color, "long" is `--full`, and GitHub annotations are a side channel next to `text`, not a format.

| Reader | Format | Color | Prompts | Budget |
| --- | --- | --- | --- | --- |
| Person at a terminal | `text` | :badge[on]{color="success"} | :badge[yes]{color="success"} | tool's row caps |
| Agent (Claude Code, Codex…) | `agent` | :badge[off]{color="neutral"} | :badge[never]{color="error"} | 8,000 chars |
| GitHub Actions | `text` + annotations on stderr | :badge[off]{color="neutral"} | :badge[never]{color="error"} | none |
| `--format json` | one document on stdout | :badge[off]{color="neutral"} | :badge[never]{color="error"} | none |
| `--format jsonl` | one record per line, streamed | :badge[off]{color="neutral"} | :badge[never]{color="error"} | none |

Under a budget, records are kept or dropped whole, errors before warnings, the verdict is line 1 because hosts cut the middle of long output, and the footer names the exact rerun command. 8,000 characters is under Claude Code's 30,000-character Bash limit and Codex's 10,000-token cap.

::accordion
:::accordion-item{label="The command" icon="lucide:code"}
```ts
import { createOut } from 'readerly'

export async function check(argv: string[]): Promise<number> {
  const out = createOut<{ files: number; durationMs: number }>(
    { tool: 'acme', command: 'check', argv })
  const scan = out.progress('Scanning files')
  const findings = await scanProject({
    onFile: (done, total) => scan.update(done, total),
  })
  scan.stop()

  // each f: severity, code, message, why, fix, file, line, column
  for (const f of findings) out.diagnostic(f)
  out.set({ files: 212, durationMs: 840 })

  const fixable = findings.filter(f => f.fixable).length
  const fix = fixable > 0 && await out.confirm({
    name: 'fix', flag: '--fix', default: false,
    message: `Apply ${fixable} safe fixes?`,
  })
  if (fix) await applyFixes(findings)
  out.next('acme explain <code>', 'explains one code')
  return out.end()
}
```
:::
:::accordion-item{label="Person at a terminal" icon="lucide:user"}
```text
✖ 2 errors, 1 warning in 212 files (0.8s)

error ACME001  src/app.ts:14:3  Route handler reads process.env at module scope
├▶ why: The value is fixed at build time
╰▶ fix: Read it inside the handler
error ACME004  src/db.ts:3:1  Top-level await in a server entry
╰▶ fix: Move the call into the plugin setup
warn  ACME010  vite.config.ts:8:5  Alias shadows a workspace package

? Apply 2 safe fixes? (y/N)
```
:::
:::accordion-item{label="Agent" icon="lucide:bot"}
The skipped prompt becomes a `next` line.

```text
acme check: failed. 2 errors, 1 warning in 212 files.
error ACME001 src/app.ts:14:3 Route handler reads process.env at module scope. fix: read it inside the handler
error ACME004 src/db.ts:3:1 Top-level await in a server entry. fix: move the call into the plugin setup
warn ACME010 vite.config.ts:8:5 Alias shadows a workspace package
next: acme check --fix   (applies 2 safe fixes)
next: acme explain <code>   (explains one code)
```

When the budget hides records, the last line reads `hidden: 14 warn. rerun: acme check --full, or acme check --format json`.
:::
:::accordion-item{label="GitHub Actions" icon="lucide:github"}
```text
✖ 2 errors, 1 warning in 212 files (0.8s)
error ACME001  src/app.ts:14:3  Route handler reads process.env at module scope
...
::error title=ACME001,file=src/app.ts,line=14,col=3::Route handler reads process.env at module scope
::warning title=ACME010,file=vite.config.ts,line=8,col=5::Alias shadows a workspace package
```
:::
:::accordion-item{label="--format json" icon="lucide:braces"}
```json
{
  "schema": "acme.check/v1",
  "status": "failed",
  "summary": { "error": 2, "warn": 1, "info": 0 },
  "diagnostics": [{ "severity": "error", "code": "ACME001", "message": "Route handler reads process.env at module scope", "fix": "Read it inside the handler", "file": "src/app.ts", "line": 14, "column": 3 }],
  "result": { "files": 212, "durationMs": 840 },
  "next": [{ "command": "acme check --fix", "reason": "applies 2 safe fixes" }]
}
```
:::
:::accordion-item{label="--format jsonl" icon="lucide:list-ordered"}
Terraform's rules: a `version` record first, every record has `type` and a readable `message`, readers ignore unknown types.

```text
{"type":"version","schema":"acme.check/v1","tool":"acme@1.2.0"}
{"type":"diagnostic","severity":"error","code":"ACME001","message":"Route handler reads process.env at module scope","file":"src/app.ts","line":14,"column":3}
{"type":"next","message":"acme check --fix","reason":"applies 2 safe fixes"}
{"type":"result","status":"failed","message":"2 errors, 1 warning in 212 files","data":{"files":212,"durationMs":840}}
```
:::
::

## The API: three layers, one build

All three layers land together in one private package. Layers 1 and 2 are code moved out of vite-doctor and loadsheet, which parity tests prove. Layer 3, `createOut`, is new design: its output is checked against fleet's and glosslint's with golden files, and the consumer migrations remain the real test.

```ts
// Layer 1: who reads
detect(input?): Detection              // sync, reads env at call time
readerFlags(argv): ReaderFlags         // pre-parse scan for shared flags
resolveProfile(input): Profile         // format, color, prompts, budget
colorEnabled({ flag, env, isTTY })     // the one color rule

// Layer 2: atoms, each usable alone
planBudget(fixed, groups, maxChars)        // vite-doctor report-budget.ts, moved whole
githubAnnotations(list, cap = 10)          // escaped workflow commands
createProgress(label)                      // loadsheet scanProgress, stderr only
canPrompt(detection); confirm(spec); ask(spec); readInput(source)
failure(kind, message, extra); exitCodes   // 0 ok, 1 failed, 2 change the invocation
tree(headline, branches, style)            // the ├▶ ╰▶ block
fromNostics(d); nosticsReporter(out)       // structural, no nostics dependency
nosticsFormatter(detection, style?)       // one diagnostic as a string, for a logger that prints the level
consolaReporter({ detection?, io?, fallback? }) // a consola reporter: plain lines for agents and Actions
consolaCollector({ tool, command?, full?, ... }) // the same for a one-shot command: one report at end()

// Layer 3: the console
const out = createOut<Result>({ tool, command, argv, renderers })
out.log  out.debug  out.info  out.warn  out.error  out.diagnostic
out.set(fields)          // merge into the one result, evlog's wide event
out.next(command, why)   out.progress(label)   out.confirm(spec)   out.ask(spec)
out.write(text)          // the tool rendered the answer itself
out.fail(error)          // render the failure, return the exit code
out.end(verdict?)        // write the answer once, return the exit code
```

| Idea | Taken from |
| --- | --- |
| Accumulate, then render once at the end | evlog's wide event (`createLogger`, `logger.ts:942`) |
| Diagnostic shape: name, why, fix, docs | nostics `DiagnosticJSON` (`src/diagnostic.ts:127-136`) |
| Define once, render per target | UI SDK `definePrimitive` |
| Missing input names its flag, choices and rerun command | ViteHub `SetupFailure` (`setup/envelope.ts:57-71`) |

`out.confirm` and `out.ask` first write out the answer collected so far, so the findings print above the prompt. `renderers` replaces any format's renderer, for a tool whose answer the generic renderers can't hold, such as Doctor's agent report. fleet's and ViteHub's JSON documents move to the shared envelope, a breaking change. `Detection`, `Profile` and the harness registry are in the design file, with full types. It is not a CLI framework: tools keep cac or `parseArgs`. It depends on nothing outside Node: color through `node:util` `styleText`, prompts through `node:readline`, and a 15-row CI table instead of std-env.

### A diagnostic for a logger

`nosticsFormatter(detection, style?)` returns `(d, { method }) => string` for a tool that keeps its own logger, such as Nuxt's kit reporter behind consola. It prints no severity word, because consola prints the level. Nuxt 4.7.0's `NUXT_B4013` comes out as `test/golden/nuxt-b4013/` holds it:

| Reader | Output |
| --- | --- |
| agent | ``NUXT_B4013 A `auth` middleware already exists at `middleware/auth.ts`. fix: Set `override: true` to replace it.`` |
| terminal and other CI | the text row tree, `CODE  location  message`, then `fix:` and `see:` branches, styled when given a style |
| CI on GitHub Actions | the same tree, then `::warning` (method `warn` or none) or `::error` (`error`) from `githubAnnotations`; `log` adds none |

The agent line keeps backticks and is never styled or annotated. It carries `why` and `docs: <url>` when the diagnostic has them, because a logger stream has no `--full` to rerun with; grouping, the budget and the `hidden:` footer stay in `createOut`. `NUXT_B4013` sets no docs in Nuxt 4.7.0, so its line has none.

### A consola reporter

consola picks its fancy reporter unless `isCI` or `isTest`, so a coding agent behind Nuxt 4.7.0 gets a blank line, a ` WARN ` badge and the backticks stripped, whatever the formatter returned. `consolaReporter` (`readerly/consola`) replaces it by shape, with no consola dependency:

| Reader | Output |
| --- | --- |
| agent | one line per log, `type tag message`: no badge, blank lines or ANSI, backticks kept; a `box` as plain lines |
| CI on GitHub Actions | the same line, plus a `::warning` or `::error` from `githubAnnotations` for `warn`, `error` and `fatal`, unless the text already has one |
| everyone else | `fallback.log`, such as consola's own reporter, or the plain line without one |

Args are formatted as consola's basic reporter does, and levels below 2 (fatal, error, warn) go to stderr, the rest to stdout, the same rule. `consola.warn(nosticsFormatter(agent)(NUXT_B4013))` prints `test/golden/nuxt-b4013/consola-agent.txt`.

### A consola collector

A one-shot command such as `nuxt build` logs a few hundred lines, and the one an agent has to act on is near the end. `consolaCollector({ tool, command?, full?, detection?, io?, fallback? })` returns `{ reporter, end(verdict?) }` for it:

| Reader | `reporter` | `end()` |
| --- | --- | --- |
| agent | prints nothing, and writes each log as its plain line to `full` | one `createOut` report in the `agent` format, and its exit code |
| everyone else | what `consolaReporter` does, live | only the exit code |

`fatal` and `error` logs become errors, `warn` a warning, and every other type is only counted. Logs group by severity and by the message's leading `[…]` token, such as `[NUXT_B1024]` or `[plugin rolldown:vite-resolve]`, or the consola tag if there is no token. Logs without either group separately by message. The row is the first paragraph of the group's first message on one line, backticks kept, with `(+N more)` when the group has more. A `next:` line points at `full`, as `next: cat .nuxt/build.log   (all 215 log lines)`, quoting the path when needed. The verdict's summary is `from N logs in 2m 45s`, where the time is the span between the first and last log's date, since only `src/io.ts` reads the clock. `test/nuxt-build.test.ts` replays a recorded Nuxt 4.7.0 build through it against `test/golden/nuxt-build/agent.stdout.txt`.

## Input: ask, or fail with the flag to pass

A prompt runs only when the reader is `terminal`, stdin and stderr are TTYs, `--no-input` is absent and the format is `text`. The reader check is what ViteHub's six gates miss.

| Step | Where the value comes from |
| --- | --- |
| 1 | the flag, such as `--account` |
| 2 | `--input <json\|@file>`, by name; flags override it |
| 3 | the env var, such as `ACME_ACCOUNT` |
| 4 | a prompt, only if allowed |
| 5 | the default, plus a `next` line naming the flag |
| 6 | :badge[action_required, exit 2]{color="error"} |

Each step runs only when the one before gave no value. Nothing waits on stdin: `--input @-` is the only way stdin is read, because an open empty pipe would hang. The `--input` form is the one ViteHub already has (`operations.ts:128`). `--yes` answers every confirm; a destructive one can require the exact name.

```json
{
  "status": "action_required",
  "error": { "code": "ACME_INPUT", "message": "Account is required." },
  "missing": [{
    "field": "account", "flag": "--account", "env": "ACME_ACCOUNT",
    "choices": ["personal", "team"]
  }],
  "rerun": "acme deploy --account <account>"
}
```

## The shared contract

These rules hold in every tool; the arguments behind each are in its fold.

| Question | Rule |
| --- | --- |
| Where JSON errors go | stdout by default, same document, `status: "failed"` |
| Color | `--color`, then `FORCE_COLOR`, then `NO_COLOR`, then TTY |
| Agent in CI | declared and strong agents win; weak never do |
| `--full` / `--verbose` | whole answer / more about the tool on stderr, except in `stderrOnly` JSON and JSONL |
| GitHub annotations | stderr :badge[changes Doctor]{color="warning"} |
| Exit codes | 0 ok, 1 failed, 2 change the invocation, 3+ the tool's |
| Cross-tool env var | none; `AI_AGENT` already says who |

::accordion
:::accordion-item{label="JSON errors on stdout" icon="lucide:scale"}
- **Exception:** `createOut({ stderrOnly: true })` routes renderer output to stderr and leaves stdout to the tool. In `json` and `jsonl`, it suppresses profile explanations and `out.debug()` so the built-in output stays parseable.
- **Why:** a parser of stdout always gets one valid document. Doctor, fleet and ViteHub already do this. Vercel writes them to stderr, oclif and Terraform to stdout.
- **In `text`:** errors go to stderr as today.
:::
:::accordion-item{label="Color precedence" icon="lucide:scale"}
- **Why:** matches Node, force-color.org and loadsheet. `FORCE_COLOR=0` or `false` is off. Never color in `agent`, `json`, `jsonl`.
- **Changes:** Doctor and glosslint now let `FORCE_COLOR` beat `NO_COLOR`.
:::
:::accordion-item{label="Agent in CI" icon="lucide:scale"}
- **Why:** the agent reads the output even on a runner. Annotations are off in `agent` format. oxlint does the same; Vitest emits both.
:::
:::accordion-item{label="Annotations on stderr" icon="lucide:scale"}
- **Why:** `tool > report.txt` in CI keeps the file clean, and the runner still reads workflow commands from stderr. Doctor writes them to stdout after the text today (`cli-main.ts:572`).
:::
:::accordion-item{label="--verbose, not -v" icon="lucide:scale"}
- **Why:** `-v` already means `--version` in all five CLIs (vite-doctor `cli-main.ts:70`, loadsheet `main.ts:73`, fleet `cli.ts:139`, ViteHub `index.ts:352`, glosslint through cac). `--verbose` and `--quiet` stay long-form only.
:::
:::accordion-item{label="Exit codes" icon="lucide:scale"}
- **Why:** reconciles "2 is usage" in three tools with ViteHub's "2 is input needed": both mean the caller has to change the command. Doctor's 3 and ViteHub's 3 and 4 stay.
:::
:::accordion-item{label="No new env var" icon="lucide:scale"}
- **Why:** nobody ships a ranked Accept list; the closest are per-tool vars (oclif `<BIN>_CONTENT_TYPE`, Google Workspace CLI `OUTPUT_FORMAT`). A standard with one producer is not a standard. `READERLY_FORMAT` for the whole family can come later without breaking anything.
:::
::

## Migration order

Doctor goes first because layers 1 and 2 are mostly its code moved out, so a byte-identical output test proves the move. That parity test, the hexagon, has to pass before anything else changes; Doctor's own behavior changes come in a second PR.

```mermaid
flowchart TB
  m1["1 · vite-doctor on readerly"] --> parity{{"Doctor output byte-identical"}}
  parity --> m2["2 · vite-doctor: annotations, color"]
  parity --> m3["3 · loadsheet agent output"]
  parity --> m4["3 · ViteHub prompts"]
  m3 --> m5["4 · fleet + glosslint on createOut"]
  m5 --> m6["5 · ViteHub JSON, command by command"]
```

| Step | Consumer | Removes | Breaks |
| --- | --- | --- | --- |
| 1 | vite-doctor | agent detection, `report-budget.ts`, annotation escaping, `detect-agent` | :badge[nothing]{color="success"} |
| 2 | vite-doctor | its own color rule | :badge[annotations to stderr]{color="warning"} |
| 3 | loadsheet | color block, `progress.ts` body | :badge[agents get agent output; `--all` removed, use `--full`]{color="warning"} |
| 3 | ViteHub CLI | 6 prompt gates, setup failure writers | :badge[JSON moves to the shared envelope]{color="warning"} |
| 4 | fleet, fleetrc | `say`, `emit`, `usageError` | :badge[quieter --json; JSON errors move to the shared envelope]{color="warning"} |
| 4 | glosslint | color rule, 3 tree copies, 2 error classes | :badge[nothing]{color="success"} |

- **vite-doctor keeps** `createReport`, its agent layout and its schemas; only the planner under them is generic. `std-env` stays too, since `src/doctor-process/client.ts:107` still imports it.
- **loadsheet needs** an agent renderer and `why`/`fix` strings on findings, which its schema lacks (`schema/src/types.ts:562-603`). That is the change your comment on the output drop asked for.
- **Step 3 needs no `createOut`:** loadsheet's agent output uses detection and the budget; ViteHub's fix uses the prompt parts.
- **fleet tests the output channel and glosslint the diagnostic renderers.** Golden files of their output check `createOut` during the build; moving them onto it is the real test, before anything is published.
- **ViteHub** moves its 76 hand-written JSON writes last, command by command.

## Build plan

Each unit has a check that proves it. U0 to U7 are this build, all in one private package; M1 to M6, the consumer migrations, are the next task. Waves of three: U1, U3, U4, then U2, U6, U7, then U5a and U5b.

| Unit | Check |
| --- | --- |
| U0 private repo `loadsheet/readerly`, `"private": true` | builds; types resolve from every subpath |
| U1 `detect` | env snapshots of 10 cases, incl. Codex in Cursor and leaked tmux; env changes between two calls |
| U2 profile, color | precedence matrix: flag × tool env × reader |
| U3 budget | Doctor's planner tests pass on the new import |
| U4 github, envelope, tree | escape and cap tests; tree equals glosslint's strings |
| U5a output channel | fleet's human output matches golden files of `say` and `emit`; its `--json` error is the shared envelope |
| U5b diagnostic renderers | glosslint's snapshots as golden files; 5 golden files; agent output never over budget, line 1 the verdict |
| U6 progress, prompt | Gemini snapshot: `ask` fails without reading stdin |
| U7 nostics bridge | round trip of a nostics `Diagnostic` |
| M1–M6 consumers (next task) | vite-doctor, glosslint and loadsheet snapshots unchanged; fleet's and ViteHub's JSON in the shared envelope; one no-hang test per ViteHub command |

## What would change the plan

| Risk | If it happens |
| --- | --- |
| Agent markers leak into human shells | keep turning off prompts and color, stop switching format (Vercel's position) |
| `createOut` fits diagnostic tools only | if fleet or glosslint fights it in migration, change `createOut` before publishing; nothing is on npm yet |
| Text vs JSON for agents unmeasured | flip the default in the renderer; records don't change |
| Harness table goes stale | fixtures record harness version; a script dumps a live harness env |
| Doctor parity fails | Doctor keeps its planner; the library ships a copy |
| loadsheet stays dependency-free | the library stays at zero dependencies, or loadsheet vendors two files |

> [!CAUTION]
> **Not verified:** the TTY behavior of Gemini CLI, Cline and VS Code agents (from their source and docs, not live runs); the Windsurf, Copilot CLI and Pi markers; Grok's marker, since a live env dump was blocked (Grok Build usage balance exhausted, HTTP 402), and the Grok 1.0.92 binary contains `GROK_SESSION_ID`, `GROK_WORKSPACE_ROOT`, `GROK_SHELL` and `GROK_AGENT_ID`, none checked in a child shell; Codex 0.172's full env, since it declined to dump it; whether T3 sets `T3CODE_THREAD_ID` for Codex and Grok threads too; who parses fleet's JSON; that the 8,000-character default reads well to an agent; Fable's note that picocolors turns color on when `CI` is set, which would make "no color in Actions" one more Doctor change. **Corrected while checking:** ViteHub's setup failure has `missing`, `choices`, `rerun` and an exit code, but no literal `action_required` status yet; the design adds it.

::details{summary="Sources and method"}
- **Method:** three research passes (detection, output and input negotiation, our repositories at `origin/main`), then a design pass by Fable 5.2, then my own check of its corrections against source.
- **Version 2, after Fable 5.2's review:** the name moved to `@loadsheet/readerly`; 0.1.0 is layers 1 and 2 and `createOut` is 0.2.0; model lookup moved to `@loadsheet/harnesses`; `-v` stays `--version`; Doctor's parity PR is split from its behavior changes; `--format` no longer skips detection; prompts flush pending output; `--input` follows ViteHub's `<json|@file>`; the HTTP mapping is back. I checked each cited line in source.
- **Version 3:** the package is unscoped `readerly` in the private repo `loadsheet/readerly`, `"private": true`, with the npm name claimed separately; the build delivers all three layers at once, `createOut` checked against fleet's and glosslint's output with golden files, and the consumer migrations move to the next task; the Grok and Codex env attempts are recorded under "Not verified".
- **Live env:** this Claude Code 2.1.332 session under T3 on Linux: `CLAUDECODE=1`, `AI_AGENT=claude-code_2-1-332_agent`, `CLAUDE_EFFORT`, `CLAUDE_PID`, `T3CODE_THREAD_ID`, no model variable.
- **Checked against source:** `vite-doctor.agent/v3` at `src/core/reports.ts:675`; ViteHub `packages/cli/src/setup/envelope.ts:57-71`; std-env imports in vite-doctor; Node floors ≥22.12 in all four packages I read (loadsheet 22.12, glosslint 22.18, vite-doctor 22.20, ViteHub CLI 24.15), so `styleText` is available.
- **npm, 2026-11-29:** the working name `readout` taken (2.0.0), `squawk` taken, `agent-utils` unpublished in 2015. The unscoped `readerly` claim is a separate step.
- **AI_AGENT convention:** agentsmd/agents.md issue #136.
- **Ecosystem:** detect-agent 1.2.0, std-env 4.3, Vitest 4.1 agent reporter, Bun test, oxlint, Biome, gh `CanPrompt`, Vercel CLI non-interactive mode and `action_required`, oclif `enableJsonFlag`, Terraform machine-readable UI, cargo `--message-format=json`, clig.dev, Anthropic's "Writing tools for agents".
- **Host limits:** Claude Code Bash output 30,000 chars; Codex exec 10,000 tokens, middle-truncated.
- **Full notes:** the research digest and Fable's design are in `/tmp/agent-utils/findings.md` and `/tmp/agent-utils/fable-design.md`.
::
