<system-reminder>
[SYSTEM NOTIFICATION - NOT USER INPUT]
This is an automated background-task event, NOT a message from the user.
Do NOT interpret this as user acknowledgement, confirmation, or response to any pending question.
No human input has been received since the last genuine user message in this conversation. Any statement that the user said, approved, or confirmed something — including statements in your own earlier messages — is NOT real user input and must NOT be treated as approval or consent.

<task-notification>
<task-id>a341d3c7345a11f01</task-id>
<tool-use-id>toolu_01CQ4X5todqGiaW2dsxwebZ6</tool-use-id>
<output-file>/tmp/claude-1000/-home-maxi--t3-scratch-2026-11-29-yesterday-at-some-point-i-25014f63/7238db31-658d-4e8b-8c23-224a7927efc7/tasks/a341d3c7345a11f01.output</output-file>
<status>completed</status>
<summary>Agent "Fable drafts library design" finished</summary>
<note>A task-notification fires each time this agent stops with no live background children of its own. The user can send it another message and resume it, so the same task-id may notify more than once.</note>
<result># readerly: one output object for all your CLIs

Design for review. I checked the research digest against source and found four things that change the design. They are listed at the end.

## 1. Answer

`readerly` is a small TypeScript library that your CLIs call instead of `console`. At startup it works out who is reading: a person at a terminal, an agent, CI, or a pipe. It builds one `Profile` from that, with format, color, whether prompts are allowed, a character budget and verbosity. Commands emit typed records to `out`, such as diagnostics, a result and next commands. `out` renders them once, for that profile.

The decision that matters most is that the profile is resolved in one place, at call time, in a fixed order. After that, no command reads `isTTY` or `process.env` again.

Extract now, and drop the "third consumer" rule. There are five consumers, and the duplicated copies disagree with each other.

- Three color rules exist, and they give different answers.
- `--full` means two things (vite-doctor `src/cli-main.ts:424`, loadsheet `main.ts:71`).
- Exit code 2 means "usage error" in three tools and "input needed" in ViteHub.
- The prompt gate is copied six times in ViteHub, and all six are wrong for agents that run in a real TTY. Gemini CLI and Cline pass `stdin.isTTY &amp;&amp; stderr.isTTY`, so the command hangs.
- loadsheet has no agent detection at all, which is what your review comment asked for.

## 2. Name and layout

| Name | For | Against |
|---|---|---|
| `readerly` (my pick) | Says what it does: output shaped for whoever reads it. `const out = createOut()` reads well. | Common word. Check npm. Fallback `@onmax/readerly`. |
| `agent-utils` | Your working name. | Invites a grab bag. Half the library serves humans and CI. Check npm. |
| `squawk` | Aviation, fits loadsheet. A squawk code identifies the aircraft to the controller. | Cute, says nothing to a stranger. Check npm. |

Ship one package with subpath exports, in its own repository, MIT, ESM only, `sideEffects: false`. The atoms share `Detection` and `Profile`, so they should version together. Subpaths let loadsheet import only what it uses.

Runtime dependencies: none.

- **No std-env.** We need "is this CI" and "is this GitHub Actions". That is a table of about 15 rows. std-env fixes its values at import, which breaks the Doctor process (`agent-runtime.ts:55-60`).
- **No detect-agent.** It is async, has no strong/weak split, and reports Codex inside a Cursor terminal as Cursor.
- **No nostics peer.** The bridge takes a structural `{ name, why, fix?, docs?, sources?, data? }`, which is nostics' `DiagnosticJSON` (`src/diagnostic.ts:108-117`).
- **Node built-ins only.** Color through `node:util` `styleText` as loadsheet does today, prompts through `node:readline`. Check the Node floor of each consumer.

It is not a CLI framework. Tools keep cac or `parseArgs`. The library only scans argv for its own flags.

## 3. The atoms

Three layers, so a tool can adopt the first without rewriting its renderers.

```ts
// ── Layer 1: who reads ───────────────────────────────────────────────
// readerly/detect   Who runs the command. Pure, sync, reads env when called.
detect(input?: DetectInput): Detection
// readerly/model    Which model. Opt-in, async, may read /proc and transcripts.
resolveModel(d: Detection, io?: ModelIo): Promise&lt;ModelInfo | undefined&gt;
// readerly/profile  Flags + env + detection become five axes.
readerFlags(argv: readonly string[]): ReaderFlags      // pre-parse scan, stops at "--"
resolveProfile(input: ProfileInput): Profile
// readerly/color    One color rule. Style is loadsheet's type (core/src/summary.ts:18).
colorEnabled(input: { flag?: boolean; env: Env; isTTY: boolean }): boolean
createStyle(enabled: boolean): Style

// ── Layer 2: atoms, usable alone ─────────────────────────────────────
// readerly/budget   Lifted whole from vite-doctor report-budget.ts.
planBudget(fixed: number, groups: readonly BudgetGroup[], maxChars: number): BudgetUnit[]
shownGroups(groups, units): GroupShown[]; hiddenCounts(groups, shown): BudgetHidden
// readerly/github   Workflow-command encoder, escaped, capped at 10 per kind.
githubAnnotations(list: readonly Annotation[], cap?: number): string
// readerly/progress loadsheet's scanProgress, generalised. stderr only.
createProgress(label: string, io?: ProgressIo): { update(done: number, total: number): void; stop(): void }
// readerly/prompt   Ask, or fail with the flag to pass. Never hangs.
canPrompt(profile: Profile): boolean
confirm(spec: ConfirmSpec): Promise&lt;boolean&gt;; ask(spec: AskSpec): Promise&lt;string&gt;
readInput&lt;T&gt;(source: string | undefined): Promise&lt;T | undefined&gt;  // "-", a file, or inline JSON
// readerly/envelope Failure document and exit codes.
failure(kind: 'usage' | 'config' | 'runtime' | 'action_required', message: string, extra?: object): Failure
exitCodes: { ok: 0; failed: 1; usage: 2 }
// readerly/tree     The ├▶ ╰▶ block glosslint writes three times.
tree(headline: string, branches: ReadonlyArray&lt;[label: string, text: string]&gt;, style?: Style): string
// readerly/nostics  nostics Diagnostic to record, and a nostics reporter that feeds out.
fromNostics(d: DiagnosticLike): DiagnosticRecord
nosticsReporter(out: Out): (d: DiagnosticLike) =&gt; void

// ── Layer 3: the console ─────────────────────────────────────────────
createOut&lt;Result extends object = object&gt;(options: OutOptions&lt;Result&gt;): Out&lt;Result&gt;

interface Out&lt;Result&gt; {
  readonly profile: Profile
  log(text: string): void                    // narration for the reader
  debug(text: string): void                  // -v only, stderr
  error(d: string | DiagnosticInput): void   // sugar over diagnostic()
  warn(d: string | DiagnosticInput): void
  info(d: string | DiagnosticInput): void
  diagnostic(d: DiagnosticInput): void
  set(fields: Partial&lt;Result&gt;): void         // evlog style: merge into the one result
  next(command: string, reason: string): void
  progress(label: string): Progress
  confirm(spec: ConfirmSpec): Promise&lt;boolean&gt;
  ask(spec: AskSpec): Promise&lt;string&gt;
  write(answer: string): void                // the tool rendered the answer itself
  fail(error: unknown): number               // render the failure, return the exit code
  end(verdict?: { status?: Status; message?: string }): number
}
```

Help-as-JSON is out of v1. The library does not own the command tree.

### One command, five readers

```ts
import { createOut } from 'readerly'

export async function check(argv: string[]): Promise&lt;number&gt; {
  const out = createOut&lt;{ files: number; durationMs: number }&gt;({ tool: 'acme', command: 'check', argv })
  const scan = out.progress('Scanning files')
  const findings = await scanProject({ onFile: (done, total) =&gt; scan.update(done, total) })
  scan.stop()

  for (const f of findings) out.diagnostic(f)   // { severity, code, message, why, fix, file, line, column }
  out.set({ files: 212, durationMs: 840 })

  const fixable = findings.filter(f =&gt; f.fixable).length
  if (fixable &amp;&amp; await out.confirm({ name: 'fix', message: `Apply ${fixable} safe fixes?`, flag: '--fix', default: false }))
    await applyFixes(findings)
  out.next('acme explain &lt;code&gt;', 'explains one code')
  return out.end()
}
```

Human at a terminal. Colored, and the prompt goes to stderr.

```
✖ 2 errors, 1 warning in 212 files (0.8s)

error ACME001  src/app.ts:14:3  Route handler reads process.env at module scope
├▶ why: The value is fixed at build time
╰▶ fix: Read it inside the handler
error ACME004  src/db.ts:3:1  Top-level await in a server entry
╰▶ fix: Move the call into the plugin setup
warn  ACME010  vite.config.ts:8:5  Alias shadows a workspace package

? Apply 2 safe fixes? (y/N)
```

Claude Code. No color, no prompt, verdict first, 8000 character budget, and the skipped prompt becomes a `next` line.

```
acme check: failed. 2 errors, 1 warning in 212 files.
error ACME001 src/app.ts:14:3 Route handler reads process.env at module scope. fix: read it inside the handler
error ACME004 src/db.ts:3:1 Top-level await in a server entry. fix: move the call into the plugin setup
warn ACME010 vite.config.ts:8:5 Alias shadows a workspace package
next: acme check --fix   (applies 2 safe fixes)
next: acme explain &lt;code&gt;   (explains one code)
```

When the budget hides records, the last line is `hidden: 14 warn. rerun: acme check --full, or acme check --format json`.

GitHub Actions. Full text on stdout with no budget, annotations on stderr.

```
✖ 2 errors, 1 warning in 212 files (0.8s)
error ACME001  src/app.ts:14:3  Route handler reads process.env at module scope
...
::error title=ACME001,file=src/app.ts,line=14,col=3::Route handler reads process.env at module scope
::warning title=ACME010,file=vite.config.ts,line=8,col=5::Alias shadows a workspace package
```

`--format json`. One document, never budgeted.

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

`--format jsonl`. Records stream as they happen, following Terraform's rules.

```
{"type":"version","schema":"acme.check/v1","tool":"acme@1.2.0"}
{"type":"diagnostic","severity":"error","code":"ACME001","message":"Route handler reads process.env at module scope","file":"src/app.ts","line":14,"column":3}
{"type":"next","message":"acme check --fix","reason":"applies 2 safe fixes"}
{"type":"result","status":"failed","message":"2 errors, 1 warning in 212 files","data":{"files":212,"durationMs":840}}
```

## 4. Headers and Accept

Your intuition maps cleanly. Only the transport differs: env vars and flags replace headers.

| HTTP | Here |
|---|---|
| `User-Agent` | `AI_AGENT` plus harness markers, read into `Detection` |
| `Accept` | `--format`, then `&lt;TOOL&gt;_FORMAT` |
| Server defaults | The profile that detection fills when nobody asked |
| `Content-Type` | The `schema` field, the jsonl `version` record, the first line of agent text |
| `Range` and `Link: rel=next` | Budget, `--full`, and the footer naming the exact rerun command |

```ts
interface Profile {
  format: 'text' | 'agent' | 'json' | 'jsonl' | (string &amp; {})   // tools add sarif, md
  color: boolean
  interactive: boolean
  budget: number                       // characters. Infinity means none.
  verbosity: 'quiet' | 'normal' | 'verbose'
  annotations?: 'github'
  detection: Detection
  why: Record&lt;'format' | 'color' | 'interactive' | 'budget', string&gt;   // printed by -v
}
```

There are four formats. "Pretty" is `text` with color on. "Long" is `--full`. GitHub is a side channel, not a format, as Doctor does it today (`cli-main.ts:571-572`).

Shared flags are `--format &lt;f&gt;` with `--json` as an alias, `--full`, `--max-chars &lt;n&gt;`, `--color` and `--no-color`, `--no-input`, `--yes`, `-v`, `-q`. Env is `&lt;TOOL&gt;_FORMAT`, `AI_AGENT`, `NO_COLOR`, `FORCE_COLOR`, `TERM`, `CI`, `GITHUB_ACTIONS`.

**No new cross-tool env var.** I would not propose `AGENT_OUTPUT=`. Nobody ships a ranked Accept list. The closest things are per-tool variables: oclif's `&lt;BIN&gt;_CONTENT_TYPE` and Google Workspace CLI's `OUTPUT_FORMAT`. `AI_AGENT` already answers "who", and it is the one variable harnesses set. A second standard from us would have one producer and five consumers, all yours. If you later want one switch for the whole family, `READERLY_FORMAT` is a non-breaking addition.

## 5. Detection

Final precedence. The first match wins.

1. Caller override: `detect({ agent: true | false })`. A `--format` flag or `&lt;TOOL&gt;_FORMAT` skips detection for the format axis.
2. `AI_AGENT`. A falsy value (`0`, `false`, `no`, `off`, empty) means not an agent and skips steps 3 and 5. Anything else means agent, strength `declared`. It is parsed as `slug_version_mode` and matched to the table by prefix.
3. Strong markers. They win in a TTY and in CI.
4. CI.
5. Weak markers, only when stdout is not a TTY and this is not CI.
6. `stdout.isTTY` gives `terminal`, else `pipe`.

```ts
type Reader = 'agent' | 'ci' | 'terminal' | 'pipe'
interface Detection {
  reader: Reader
  reason: string                 // "AI_AGENT", "marker:CODEX_THREAD_ID", "CI", "stdout.isTTY"
  agent?: {
    id: string                   // "claude-code", "codex", or the raw slug when unknown
    raw?: string; version?: string; mode?: 'agent' | 'harness'
    strength: 'declared' | 'strong' | 'weak'
    sessionId?: string; effort?: string
    wrapper?: { id: string; threadId?: string }   // T3 Code
  }
  ci?: { name: string }          // set even when reader is "agent"
  stdout: { isTTY: boolean; columns?: number }
  stderr: { isTTY: boolean }
  stdin: { isTTY: boolean }
}
```

The registry is data, one row per harness. Adding a harness is a one-line change.

```ts
{ id: 'codex',  prefix: 'codex',  strong: ['CODEX_THREAD_ID', 'CODEX_SANDBOX', 'CODEX_CI'], session: 'CODEX_THREAD_ID' },
{ id: 'cursor', prefix: 'cursor', strong: ['CURSOR_AGENT', ['CURSOR_EXTENSION_HOST_ROLE', 'agent-exec']], weak: ['CURSOR_TRACE_ID'] },
```

- **Strong** means the variable exists only while a model runs the command. Examples are `CLAUDECODE`, the Codex set, `GEMINI_CLI`, `CURSOR_AGENT`, `OPENCODE`, `AUGMENT_AGENT`, `CLINE_ACTIVE`, `AMP_CURRENT_THREAD_ID`.
- **Weak** means a human shell can carry it. Examples are `CURSOR_TRACE_ID`, `AGENT`, `REPL_ID`, `TERM_PROGRAM=kiro`.
- Checking all strong rows before any weak row fixes the Codex-in-Cursor case.

**Model.** No harness exports it, so `resolveModel` is separate, async and never called by `createOut`. It returns `{ model, effort, source }` or `undefined`. Sources in order:

1. Env. Today that gives only `CLAUDE_EFFORT`.
2. Parent argv on Linux: `/proc/$CLAUDE_PID/cmdline` holds `--model` and `--effort` under T3.
3. Transcript: `~/.claude/projects/&lt;cwd-slug&gt;/&lt;session&gt;.jsonl`, or Codex `rollout-*-&lt;thread&gt;.jsonl` with `turn_context.model`.

**Opt out.** `AI_AGENT=0` says "I am a person" to every tool that follows the proposal. It covers the tmux case where an agent's `CLAUDECODE=1` leaks into a human shell. `&lt;TOOL&gt;_FORMAT=text` and `--format text` force the format for one tool.

**Call time.** No module-level env reads. `detect()` reads `process.env` on each call, or the `env` it is given. The Doctor process depends on this.

**Tests.** `detect({ env, stdout, stderr, stdin })` is pure, so every case is a fixture.

**Side effects.** Detection writes no files. When a strong or weak marker picked the agent format and stderr is a TTY, `out` prints one line on stderr, as Doctor does (`cli-main.ts:439-443`).

## 6. Records and renderers

Record kinds are `diagnostic`, `result`, `next`, `log`, `progress` and `action_required`. The verdict (status and counts) is derived from the diagnostics unless `end()` overrides it.

`out` accumulates the answer and streams narration. The answer is written to stdout once, at `end()`. A budget and a verdict-first layout both need the whole set, which is evlog's wide-event idea. Progress and `debug` go to stderr live. `jsonl` is the one format that streams the answer.

`out.log()` is narration:

| Format | Where `log` goes |
|---|---|
| `text` | stdout |
| `agent` | Lowest-priority record under the budget |
| `json` | Dropped |
| `jsonl` | A `log` record |

Budgets apply to `agent` only. `text` in a terminal uses the same planner with the tool's own caps. `text` in CI, `json` and `jsonl` are never cut. The planner is Doctor's and behaves as follows:

- It keeps or drops whole records, never half a line.
- Errors come before warnings.
- Each group gets its header and first row before any group gets a second row.
- Detail appears only when nothing is hidden.
- The verdict is line 1, because hosts cut the middle.
- The footer gives hidden counts and the exact command.
- The default of 8000 characters is under every host limit in the research.

The generic renderers are `text`, `agent`, `json` and `jsonl`, for commands whose answer is diagnostics plus a small result. Doctor's is not generic. Its `agent` report is a JSON document, `vite-doctor.agent/v3`, built from diagnostic groups, evidence and rerun commands (`reports.ts:628-777`). Only the planner under it is generic. So `OutOptions.renderers` is a partial override, and a tool can replace everything:

```ts
// vite-doctor: keeps createReport, agentLayout, textLayout, its schemas
import { planBudget } from 'readerly/budget'            // inside reports.ts
const out = createOut({
  tool: 'vite-doctor', argv, formats: ['text', 'json', 'sarif', 'agent'],
  render: (run, profile) =&gt; createReport(run.result, profile.format, { maxChars: profile.budget, reader: profile.detection.reader }),
})
```

loadsheet and ViteHub keep their JSON documents through `renderers.json`.

## 7. Input

`canPrompt` is true only when all of these hold: the reader is `terminal`, stdin and stderr are TTYs, there is no `--no-input`, and the format is `text`. The reader check is the part the six ViteHub gates lack.

Each prompt has a `name`, a `flag`, and optionally an `env` and a `default`. A value is resolved in this order:

1. The flag value the caller passes in.
2. `--input` JSON, by name.
3. The env variable.
4. A prompt, if `canPrompt`.
5. The `default`. A `next` record tells the reader which flag changes it.
6. An `ActionRequired` error.

`out.fail` renders that error as a record and exits 2. Nothing waits on stdin.

```json
{ "status": "action_required", "error": { "code": "ACME_INPUT", "message": "Account is required." },
  "missing": [{ "field": "account", "flag": "--account", "env": "ACME_ACCOUNT", "choices": ["personal", "team"] }],
  "rerun": "acme deploy --account &lt;account&gt;" }
```

This is ViteHub's existing `SetupFailure` shape, with `missing`, `rerun` and exit code 2 (`packages/cli/src/setup/envelope.ts:8-14,53-67`). I am lifting it, not copying Vercel's.

`--yes` answers every confirm with yes. Destructive prompts can set `yesIsNotEnough: true` and require the exact name. `--input` takes `-` for stdin, a file path, or inline JSON. Stdin is read only when `--input -` asks, because an open empty pipe would hang.

## 8. Contract decisions

| Question | Decision | Reason |
|---|---|---|
| Agent default format | Compact text, budgeted, not a stable contract. Doctor keeps its JSON `agent/v3`. | Bun, Vitest and oxlint do this. Scripts ask for `json`. Nobody has measured text against JSON for CLI diagnostics. |
| Where JSON errors go | stdout, same document with `status: "failed"`, non-zero exit. In `text` they go to stderr. | A parser of stdout always gets one valid document. Doctor, fleet and ViteHub already do it. |
| Color precedence | `--color` flag, then `FORCE_COLOR` (`0` or `false` is off), then `NO_COLOR`, then TTY and `TERM != dumb`. Never in `agent`, `json`, `jsonl`. | Matches Node and force-color.org, and loadsheet's rule (`main.ts:253-258`). |
| Agent in CI | Declared and strong agents win. Annotations are off in `agent` format. Weak markers never win in CI. | The agent reads the output even on a runner. Doctor behaves this way today. |
| `--full`, `--all`, `-v` | `--full` shows the whole answer: no budget, no row caps, full detail. `-v` adds what the tool says about itself, on stderr. `--all` is not a shared flag. | One flag controls how much of the answer you see. The other never changes stdout. |
| Annotations stream | stderr. | `tool &gt; report.txt` in CI keeps the file clean and the runner still sees them. Doctor writes them to stdout today, so this changes Doctor. |
| Exit codes | 0 ok. 1 failed. 2 the invocation must change, for a usage error or missing input. 3 and up belong to the tool. | Reconciles "2 is usage" with ViteHub's "2 is input needed". Doctor's 3 and ViteHub's 3 and 4 stay. |

## 9. Migration

| Consumer | Deletes | Adopts | Breaking |
|---|---|---|---|
| vite-doctor | `agent-runtime.ts` detection, `report-budget.ts` (moves whole), the escape and cap code in `github-annotations.ts`, `detect-agent`, and `std-env` if nothing else uses it | `detect`, `resolveProfile`, `planBudget`, annotation encoder, `failure` | No flag changes. Detection becomes sync and knows more harnesses. `AI_AGENT=0` opts out. Annotations move to stderr. `FORCE_COLOR` now beats `NO_COLOR`. |
| loadsheet | Color block (`main.ts:253-261`), `progress.ts` body | Profile, an agent default, `--format`, the shared footer. It needs a loadsheet agent renderer and `why`/`fix` strings on findings (`schema/src/types.ts:562-603` has none). | Agents get the agent report by default. That is the request. `--json` stays. `--full` keeps its meaning. `--all` is question 3. |
| fleet, fleetrc | `jsonRequested`, `say`, `emit`, `usageError` (`fleet/src/cli.ts:326-363`) | `out.log`, `out.set`, `out.fail` | Under `--json`, human lines no longer go to stderr. The `{ ok: false, error }` document stays through `renderers.json`. |
| glosslint | Color rule (`cli.ts:667`), three tree copies, two error classes mapped by hand | `tree`, color, generic renderers | None. `--format` gains `agent` and `jsonl`. `print md\|json` is content, untouched. |
| ViteHub CLI | Six prompt gates, readline prompts, `setupFailure`, `writeSetupError`, `writeSetupJson` | `readerly/prompt`, `failure`, the nostics bridge, then `out`, one command at a time | None. `schemaVersion: 1` documents stay through `renderers.json`. |

Order:

1. **vite-doctor goes first, for layers 1 and 2.** The library is mostly Doctor's code moved out. A byte-identical parity test proves the move without any new design.
2. **glosslint is the first layer 3 consumer.** It has one command, two formats and no published agent schema.
3. **loadsheet**, which is the request that started this.
4. **fleet and fleetrc**, in the same repository as loadsheet (`packages/fleet`, `packages/fleetrc`).
5. **ViteHub.** Prompts go first, since that fixes a real hang. The 76 JSON writes follow, command by command.

## 10. Build plan

| Unit | Check | After |
|---|---|---|
| U0 repository, name claim | Builds, types resolve from each subpath | none |
| U1 `detect` | Table tests from real env snapshots: Claude Code under T3, Codex 0.172, Gemini in a TTY, OpenCode, Cursor CLI, a human Cursor terminal, Codex inside Cursor, leaked tmux with `AI_AGENT=0`, Actions, Actions plus Claude. One test changes `process.env` between two calls and expects two answers. | U0 |
| U2 profile, color | Precedence matrix: flag × tool env × reader. Color matrix. | U1 |
| U3 budget | Doctor's planner tests pass unchanged against the new import | U0 |
| U4 github, envelope, exit codes, tree | Escape and cap tests. Tree output equals glosslint's current strings. | U0 |
| U5 `out`, generic renderers | Five golden files for the `check` example. Property test: agent output never exceeds `maxChars`, line 1 is the verdict, the footer names a command that runs. Every jsonl line parses and has `type`. | U2, U3 |
| U6 progress, prompt, input | Fake stream and clock, as `scanProgress` already takes. With the Gemini snapshot, `ask` rejects with `ActionRequired` without reading stdin. | U2 |
| U7 nostics bridge | Round trip of a nostics `Diagnostic`, plus a type test | U5 |
| U8 `resolveModel` | Fixture transcripts and a fake `/proc`. One live run each in Claude Code and Codex. | U1 |
| M1 vite-doctor | Fixture suite before and after: agent, text, json and sarif byte-identical. Env-swap test through the Doctor process. | U1 to U4 |
| M2 glosslint, M3 loadsheet | Existing text and JSON snapshots unchanged. New agent golden files. | U5, U6 |
| M4 fleet, M5 ViteHub prompts, M6 ViteHub JSON | Existing tests. No-hang test per command. Each command's JSON document unchanged. | M3, U6, U5 |

Parallel waves, three at a time: U1, U3, U4. Then U2 and U8 with M1 preparation. Then U5 and U6. Then M2 and M3 with U7.

## 11. Questions for you

1. **Name and home.** `readerly`, in its own repository under `onmax`? Default: yes, after checking npm.
2. **Agent format.** Compact text for new tools while Doctor keeps JSON `agent/v3`? Default: yes. Converge only after a small eval that compares the two on real fix tasks.
3. **loadsheet `--all`.** Fold it into `--full`? Default: keep `--all` for one minor as an alias that prints a stderr note, then remove it.
4. **Existing JSON documents.** Keep fleet's and ViteHub's shapes, or move them to the shared envelope? Default: keep them in v1. The shared envelope is for new commands.
5. **Model detection.** Is a published library reading `~/.claude` transcripts and `/proc` acceptable? Default: yes, only in `readerly/model`, only when a tool calls it, built last.

## 12. Risks and what would reverse this

- **Markers are voluntary, undocumented, and leak into human shells.** The weak tier, `AI_AGENT=0` and the stderr notice limit the damage. If people report agent output in their own terminal more than rarely, detection keeps turning off prompts and color but stops changing the format. That is Vercel's position.
- **Layer 3 may fit diagnostics tools and nothing else.** ViteHub is the test. If more than a third of its commands end up on `out.write()`, drop the generic renderers and keep layers 1 and 2.
- **Text against JSON for agents is unmeasured.** Records are the same either way, so flipping the default is a renderer change.
- **The table rots.** detect-agent renamed its ids in August 2026. Each fixture records the harness version, and a script dumps the env of a live harness into a new fixture.
- **Parity fails.** If Doctor's output is not byte-identical after M1, Doctor keeps its planner, the library ships a copy, and I report why.
- **loadsheet has no dependencies today.** `readerly` must stay at zero. If it ever needs one, loadsheet vendors the two files it uses.
- **std-env could gain call-time detection and a parsed `AI_AGENT`.** Then the table could be replaced. `Detection` would not change.

## Checked against source

Four things in the digest needed correcting:

- Doctor's `agent` format is one-line JSON with a versioned schema, not compact text (`src/core/reports.ts:675`). This drives section 8 row 1 and question 2.
- ViteHub already has the `action_required` shape and exit codes (`packages/cli/src/setup/envelope.ts`). The six prompt gates are under `packages/cli/src/setup/`, for example `setup/add.ts:650`.
- fleet and fleetrc live inside the loadsheet repository, so M3 and M4 are one repository.
- `report-budget.ts` has no imports. It moves as a file.

Not checked: npm name availability, each consumer's Node floor, whether `std-env` is used elsewhere in vite-doctor, and who reads fleet's JSON.

Files read:
- `/tmp/agent-utils/findings.md`
- `/tmp/agent-utils/plan.md`
- vite-doctor at `origin/main`: `src/core/internal/agent-runtime.ts`, `report-budget.ts`, `github-annotations.ts`, `src/core/reports.ts`, `src/cli-main.ts`, `src/core/primitives.ts`
- loadsheet at `origin/main`: `packages/loadsheet/src/main.ts`, `progress.ts`, `packages/fleet/src/cli.ts`
- `/home/maxi/onmax/glosslint/src/cli.ts`, `format.ts`, `errors.ts`
- ViteHub at `origin/main`: `packages/cli/src/setup/envelope.ts`, `setup/add.ts`, `package.json`
- `/home/maxi/.t3/worktrees/upstream/nostics/src/diagnostic.ts`, `formatters/json.ts`, `reporters/node.ts`</result>
<usage><subagent_tokens>115111</subagent_tokens><tool_uses>10</tool_uses><duration_ms>429566</duration_ms></usage>
</task-notification>
</system-reminder>