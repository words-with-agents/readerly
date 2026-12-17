---
title: Detection and profile
description: Reference for readerly/detect and readerly/profile, including detect, harnesses, AI_AGENT parsing, ciName, resolveProfile and readerFlags.
navigation.order: 14
navigation.group: Reference
icon: i-lucide-radar
---

These [detection](/guide/readers) and profile examples redirect stdout, stderr and stdin.

## readerly/detect

### detect

```ts
function detect(input?: DetectInput): Detection
interface DetectInput { env?: Env; stdout?: { isTTY?: boolean; columns?: number }; stderr?: { isTTY?: boolean }; stdin?: { isTTY?: boolean }; agent?: boolean }
interface Detection { reader: Reader; reason: string; agent?: AgentInfo; ci?: { name: string }; stdout: { isTTY: boolean; columns?: number }; stderr: { isTTY: boolean }; stdin: { isTTY: boolean } }
interface AgentInfo { id: string; strength: "declared" | "strong" | "weak"; raw?: string; version?: string; mode?: "agent" | "harness"; sessionId?: string; effort?: string; wrapper?: { id: string; threadId?: string } }
```

Synchronous and silent; missing fields read from `processIo()`. Passing `agent: true` forces the reader and includes matching `agent` details (an `AI_AGENT` opt-out suppresses marker details). Passing `agent: false` skips agent detection.

```ts [detect.ts]
import { detect } from "readerly/detect";

console.log(JSON.stringify(detect(), null, 2));
```

```sh
CLAUDECODE=1 CLAUDE_CODE_SESSION_ID=session-1 CLAUDE_EFFORT=high T3CODE_THREAD_ID=thread-1 node detect.ts
```

```json [Output]
{
  "reader": "agent",
  "reason": "marker:CLAUDECODE",
  "agent": {
    "id": "claude-code",
    "strength": "strong",
    "sessionId": "session-1",
    "effort": "high",
    "wrapper": {
      "id": "t3-code",
      "threadId": "thread-1"
    }
  },
  "stdout": {
    "isTTY": false
  },
  "stderr": {
    "isTTY": false
  },
  "stdin": {
    "isTTY": false
  }
}
```

### harnesses

```ts
const harnesses: readonly HarnessRow[]
type Marker = string | readonly [name: string, value: string]
interface HarnessRow { id: string; prefix?: string | readonly string[]; strong?: readonly Marker[]; weak?: readonly Marker[]; session?: string; effort?: string; version?: string; verified?: boolean }
```

Bare markers match when set and not `0`, `false`, `no`, `off` or empty (trimmed, any case); `[name, value]` tuples match the exact trimmed value.

| `id` | Strong markers | Weak markers | `sessionId` | Also reads |
| --- | --- | --- | --- | --- |
| `claude-code` | `CLAUDECODE` | | `CLAUDE_CODE_SESSION_ID` | `CLAUDE_EFFORT` (`effort`) |
| `codex` | `CODEX_THREAD_ID`, `CODEX_SANDBOX`, `CODEX_CI` | | `CODEX_THREAD_ID` | `CODEX_VERSION` (`version`) |
| `gemini` | `GEMINI_CLI` | | | |
| `cline` | `CLINE_ACTIVE` | | | |
| `opencode` | `OPENCODE` | | `OPENCODE_SESSION_ID` | |
| `cursor` | `CURSOR_AGENT`, `CURSOR_EXTENSION_HOST_ROLE=agent-exec` | `CURSOR_TRACE_ID` | `CURSOR_CONVERSATION_ID` | |
| `augment` | `AUGMENT_AGENT` | | | |
| `amp` | `AMP_CURRENT_THREAD_ID` | | `AMP_CURRENT_THREAD_ID` | |
| `copilot` | | | | `AI_AGENT` prefix `github_copilot` |
| `grok` | | `GROK_SESSION_ID`, `GROK_AGENT_ID` | `GROK_SESSION_ID` | |
| `kiro` | | `TERM_PROGRAM=kiro` | | |
| `goose` | `AGENT=goose` + `GOOSE_TERMINAL=1` (`marker:GOOSE_TERMINAL`) | `GOOSE_TERMINAL` alone | | |
| `replit` | | `REPL_ID` | | |
| `windsurf` | | `WINDSURF_CASCADE_TERMINAL` | | |
| `pi` | | | | `AI_AGENT=pi` or weak `AGENT=pi` |
| `t3-code` | | `T3CODE_THREAD_ID` | `T3CODE_THREAD_ID` | `wrapper` beside another agent |

Bare non-falsy `AGENT` is a weak marker (`weak:AGENT`) giving a matching lowercased `id` or `"unknown"`.

### `AI_AGENT` parsing

Values outside `^[A-Za-z0-9_.-]{1,64}$` give `id: "unknown"`. Valid values lowercase and split on `_`. Trailing `agent` or `harness` sets `mode`; trailing digits with `-` or `.` set `version` (`-` becomes `.`) if another segment remains. The longest prefix followed by `_`, `-` or end sets `id`, else remaining segments join on `_` (`1`, `true`, `yes`, `on` or empty give `"unknown"`). `raw` holds the trimmed value.

| `AI_AGENT` | `id` | `version` | `mode` |
| --- | --- | --- | --- |
| `claude-code_2-1-332_agent` | `claude-code` | `2.1.332` | `agent` |
| `codex` | `codex` | | |
| `opencode_1.4.2` | `opencode` | `1.4.2` | |
| `github_copilot_vscode_agent` | `copilot` | | `agent` |
| `new-tool_3-0_agent` | `new-tool` | `3.0` | `agent` |
| `1` | `unknown` | | |

### ciName

```ts
function ciName(env: Env): string | undefined
```

Returns the first matching provider, `"generic"` for bare `CI`, or `undefined` (including `CI=0`/`false`/`no`/`off`, even with `GITHUB_ACTIONS`). Only `github-actions` changes `createOut` output; `CODEX_CI` is a Codex marker.

| `ci.name` | Variable |
| --- | --- |
| `github-actions` | `GITHUB_ACTIONS` |
| `gitlab` | `GITLAB_CI` |
| `circleci` | `CIRCLECI` |
| `travis` | `TRAVIS` |
| `buildkite` | `BUILDKITE` |
| `azure-pipelines` | `TF_BUILD` |
| `bitbucket` | `BITBUCKET_BUILD_NUMBER` |
| `jenkins` | `JENKINS_URL` |
| `teamcity` | `TEAMCITY_VERSION` |
| `drone` | `DRONE` |
| `woodpecker` | `CI=woodpecker` |
| `appveyor` | `APPVEYOR` |
| `vercel` | `VERCEL` |
| `netlify` | `NETLIFY` |
| `cloudflare-pages` | `CF_PAGES` |
| `generic` | `CI` |

## readerly/profile

### resolveProfile

```ts
function resolveProfile(input: ProfileInput): Profile
interface ProfileInput { tool: string; flags?: ReaderFlags; argv?: readonly string[]; detection?: Detection; env?: Env; formats?: readonly string[] }
```

Returns `Profile`; throws a `usage` `FailureError` on bad `--format` or `--max-chars`.

| `Profile` field | Value |
| --- | --- |
| `format` | From `--format`, `--json`, `<TOOL>_FORMAT`, then detection. |
| `color` | `false` in `agent`, `json`, `jsonl`; else the [color rule](/guide/flags#color). |
| `interactive` | `true` only for `terminal` on `text`, no `--no-input`, TTY stdin and stderr. |
| `budget` | `Infinity` (`--full`), `n` (`--max-chars`), `8000` (`agent` format or agent on `text`), else `Infinity`. |
| `full`, `yes`, `verbosity` | `--full`, `--yes`/`-y`, and `"verbose" \| "quiet" \| "normal"`. |
| `annotations` | `"github"` for `ci` on `github-actions` with `text`; `undefined` otherwise. |
| `detection`, `why` | `Detection` used, and reasons for `format`, `color`, `interactive`, `budget`. |

```ts [profile.ts]
import { detect } from "readerly/detect";
import { formatEnvName, resolveProfile } from "readerly/profile";
import { canPrompt } from "readerly/prompt";

const detection = detect();
const { detection: _, ...profile } = resolveProfile({ tool: "acme", argv: process.argv.slice(2), detection });
console.log(JSON.stringify({ reader: detection.reader, reason: detection.reason, ...profile }, (key, value) => (value === Infinity ? "Infinity" : value), 2));
console.log(formatEnvName("acme") + ", canPrompt: " + canPrompt(detection));
```

```sh
CI=true GITHUB_ACTIONS=true node profile.ts
```

```text [Output]
{
  "reader": "ci",
  "reason": "CI:github-actions",
  "format": "text",
  "color": false,
  "interactive": false,
  "budget": "Infinity",
  "full": false,
  "yes": false,
  "verbosity": "normal",
  "why": {
    "format": "detected ci (CI:github-actions)",
    "color": "stdout is not a TTY",
    "interactive": "reader is ci",
    "budget": "no budget for ci on text"
  },
  "annotations": "github"
}
ACME_FORMAT, canPrompt: false
```

### readerFlags

```ts
function readerFlags(argv: readonly string[]): ReaderFlags
interface ReaderFlags { format?: string; json: boolean; full: boolean; maxChars?: string; color?: boolean; noInput: boolean; yes: boolean; verbose: boolean; quiet: boolean; input?: string; rest: string[] }
```

Scans `argv` without mutating or throwing; valued flags stay strings ([Wire the reader flags](/guide/flags)).

### formatEnvName

```ts
function formatEnvName(tool: string): string
```

Returns `<TOOL>_FORMAT` (`formatEnvName("vite-doctor")` is `"VITE_DOCTOR_FORMAT"`).
