---
title: Readers
description: How readerly detects a coding agent, CI, a person at a terminal or a pipe, the harness markers it reads, AI_AGENT parsing and agents in CI.
navigation.order: 3
icon: i-lucide-scan-eye
---

readerly sorts every run into one of four readers: `agent`, `ci`, `terminal` or `pipe`.

| `Reader` | Who reads the output |
| --- | --- |
| `agent` | A coding agent such as Claude Code, Codex or Gemini CLI |
| `ci` | A CI job, such as GitHub Actions or GitLab CI |
| `terminal` | A person at a terminal |
| `pipe` | Another program, a file or a pipe |

A program passing `--format json` or `--json` picks a [format](/guide/formats), not a fifth `Reader`. Detection still runs, so `--format text` under Gemini CLI in a TTY still sets `profile.interactive` to `false` and keeps the [agent budget](/guide/agents#budget).

## Detection order

`detect()` checks these signals in order and stops at the first match. Run any command with `--verbose` ([Flags](/guide/flags#seeing-why-with-verbose)) to see which step won.

| Step | Signal | `reader` | `Detection.reason` |
| --- | --- | --- | --- |
| 1 | `detect({ agent: true \| false })` | `agent`, or fallback | `override` |
| 2 | `AI_AGENT` set and not falsy | `agent` | `AI_AGENT` |
| 3 | Strong harness marker | `agent` | `marker:<NAME>` |
| 4 | CI provider variable | `ci` | `CI:<name>` |
| 5 | Weak marker, off a TTY and outside CI | `agent` | `weak:<NAME>` |
| 6 | `stdout.isTTY` | `terminal` | `stdout.isTTY` |
| 7 | Anything else | `pipe` | `stdout not a TTY` |

Every strong marker is checked across all harnesses before any weak marker, so Codex inside a Cursor terminal reports `codex`, not `cursor`.

## Known harnesses

[`src/registry.ts`](https://github.com/words-with-agents/readerly/blob/main/src/registry.ts) lists each harness readerly knows. A bare marker counts when set and not `0`, `false`, `no`, `off` or empty; `NAME=value` must match exactly.

| `id` | Strong markers | Weak markers | `sessionId` from | Also reads |
| --- | --- | --- | --- | --- |
| `claude-code` | `CLAUDECODE` | | `CLAUDE_CODE_SESSION_ID` | `CLAUDE_EFFORT` as `effort` |
| `codex` | `CODEX_THREAD_ID`, `CODEX_SANDBOX`, `CODEX_CI` | | `CODEX_THREAD_ID` | `CODEX_VERSION` as `version` |
| `gemini`\* | `GEMINI_CLI` | | | |
| `cline`\* | `CLINE_ACTIVE` | | | |
| `opencode` | `OPENCODE` | | `OPENCODE_SESSION_ID` | |
| `cursor` | `CURSOR_AGENT`, `CURSOR_EXTENSION_HOST_ROLE=agent-exec` | `CURSOR_TRACE_ID` | `CURSOR_CONVERSATION_ID` | |
| `augment`\* | `AUGMENT_AGENT` | | | |
| `amp`\* | `AMP_CURRENT_THREAD_ID` | | `AMP_CURRENT_THREAD_ID` | |
| `copilot`\* | | | | |
| `grok`\* | | `GROK_SESSION_ID`, `GROK_AGENT_ID` | `GROK_SESSION_ID` | |
| `kiro`\* | | `TERM_PROGRAM=kiro` | | |
| `goose`\* | `AGENT=goose` together with `GOOSE_TERMINAL=1` | `GOOSE_TERMINAL` alone | | |
| `replit`\* | | `REPL_ID` | | |
| `windsurf`\* | | `WINDSURF_CASCADE_TERMINAL` | | |
| `pi`\* | | | | |
| `t3-code` | | `T3CODE_THREAD_ID` | `T3CODE_THREAD_ID` | |

\* Markers taken from the harness's source or docs, not from a live run.

`copilot` and `pi` have no markers and are detected through `AI_AGENT`, such as `AI_AGENT=github_copilot_vscode_agent`. A bare `AGENT` variable acts as a weak marker: `AGENT=goose` reports `goose`, and `AGENT=1` reports `unknown`. When `T3CODE_THREAD_ID` is set alongside another agent, `AgentInfo.wrapper` is `{ id: "t3-code", threadId }`.

## Signal strength

`AgentInfo.strength` records how confident detection is:

| `strength` | Source | Trusted |
| --- | --- | --- |
| `declared` | `AI_AGENT` | Always, checked before any marker |
| `strong` | Variable set only while a model runs the command | Always, including in a TTY (Gemini CLI, Cline) and in CI |
| `weak` | Variable that can also sit in a person's shell (`CURSOR_TRACE_ID`) | Only when stdout is not a TTY and the run is not in CI |

## `AI_AGENT` parsing and opt-out

A harness or wrapper declares itself with `AI_AGENT`. Values outside `^[A-Za-z0-9_.-]{1,64}$` give `id: "unknown"`. Otherwise readerly lowercases the value, splits on `_`, takes a trailing `agent` or `harness` as `mode`, takes a trailing digit segment joined by `-` or `.` (when more than one segment remains) as `version` with `-` turned into `.`, and picks the longest registry prefix followed by `_`, `-` or the end. Remaining values `1`, `true`, `yes`, `on` or empty give `unknown`. `AgentInfo.raw` keeps the original string.

| `AI_AGENT` | `id` | `version` | `mode` |
| --- | --- | --- | --- |
| `claude-code_2-1-332_agent` | `claude-code` | `2.1.332` | `agent` |
| `codex` | `codex` | | |
| `opencode_1.4.2` | `opencode` | `1.4.2` | |
| `github_copilot_vscode_agent` | `copilot` | | `agent` |
| `new-tool_3-0_agent` | `new-tool` | `3.0` | `agent` |
| `1` | `unknown` | | |

Opt-out values (`0`, `false`, `no`, `off` or empty, trimmed and case-insensitive) skip steps 3 and 5 and fall through to CI, terminal or pipe. Set `export AI_AGENT=0` in a tmux session or shell where an agent left variables like `CLAUDECODE=1` behind.

## CI providers and agents in CI

A declared or strong agent beats CI: `reader` is `agent` and `Detection.ci` still names the provider. Weak markers never beat CI. An agent running in GitHub Actions gets the `agent` format and no [GitHub annotations](/guide/formats#github-actions).

`ciName(env)` in [`src/ci.ts`](https://github.com/words-with-agents/readerly/blob/main/src/ci.ts) checks these in order:

| `ci.name` | Variable | `ci.name` | Variable |
| --- | --- | --- | --- |
| `github-actions` | `GITHUB_ACTIONS` | `teamcity` | `TEAMCITY_VERSION` |
| `gitlab` | `GITLAB_CI` | `drone` | `DRONE` |
| `circleci` | `CIRCLECI` | `woodpecker` | `CI=woodpecker` |
| `travis` | `TRAVIS` | `appveyor` | `APPVEYOR` |
| `buildkite` | `BUILDKITE` | `vercel` | `VERCEL` |
| `azure-pipelines` | `TF_BUILD` | `netlify` | `NETLIFY` |
| `bitbucket` | `BITBUCKET_BUILD_NUMBER` | `cloudflare-pages` | `CF_PAGES` |
| `jenkins` | `JENKINS_URL` | `generic` | `CI` |

`CI=0`, `false`, `no` or `off` disables CI detection even when `GITHUB_ACTIONS` is set. `CODEX_CI` is a Codex marker, not CI. Only `github-actions` changes the output. For calling `detect()` directly, see [API](/guide/api#readerlydetect).
