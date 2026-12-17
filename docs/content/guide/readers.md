---
title: Readers
description: How readerly classifies every run as agent, ci, terminal or pipe, signal strength, agents inside CI and opting out with AI_AGENT=0.
navigation.order: 10
navigation.group: Concepts
icon: i-lucide-scan-eye
---

readerly classifies every run into four readers: `agent`, `ci`, `terminal` or `pipe`. A **harness** is the coding agent runtime running your command. A **marker** is an environment variable that identifies a harness.

Passing `--json` or `--format json` selects a [format](/guide/formats), not a fifth reader. Detection still runs, so `--format text` under an agent (such as Gemini CLI in a TTY) keeps `profile.interactive` at `false` and `profile.budget` at `8000`.

## Detection order

`detect()` checks seven signals in order and stops at the first match. Every strong marker is checked across all harnesses before any weak marker, so Codex inside Cursor reports `codex`.

| Step | Signal | `reader` | `Detection.reason` |
| --- | --- | --- | --- |
| 1 | `detect({ agent: true \| false })` | `agent`, or CI/terminal/pipe | `override` |
| 2 | `AI_AGENT` set and not falsy | `agent` | `AI_AGENT` |
| 3 | Strong harness marker | `agent` | `marker:<NAME>` |
| 4 | CI provider variable | `ci` | `CI:<name>` |
| 5 | Weak marker, off a TTY and outside CI | `agent` | `weak:<NAME>` |
| 6 | `stdout.isTTY` | `terminal` | `stdout.isTTY` |
| 7 | Anything else | `pipe` | `stdout not a TTY` |

```ts [detect.ts]
import { detect } from "readerly/detect";

console.log(JSON.stringify(detect(), null, 2));
```

These runs redirect stdout, stderr and stdin, so every `isTTY` is `false` (at a terminal, the opt-out below returns `terminal` instead of `pipe`).

```sh
CLAUDECODE=1 node detect.ts
```

```json [Output]
{
  "reader": "agent",
  "reason": "marker:CLAUDECODE",
  "agent": {
    "id": "claude-code",
    "strength": "strong"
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

## Strong and weak markers

| `AgentInfo.strength` | Source | When trusted |
| --- | --- | --- |
| `declared` | `AI_AGENT` | Always, checked before any marker |
| `strong` | Variable set only while a model runs a command | Always, including in a TTY and in CI |
| `weak` | Variable that can sit in a person's shell (`CURSOR_TRACE_ID`) | Only when stdout is not a TTY and outside CI |

## Agents in CI and opting out

A declared or strong agent beats CI: `reader` is `agent` while `Detection.ci` still names the provider. An agent in GitHub Actions gets `agent` format and no annotations. Weak markers never beat CI.

```sh
AI_AGENT=claude-code CI=true GITHUB_ACTIONS=true node detect.ts
```

```json [Output]
{
  "reader": "agent",
  "reason": "AI_AGENT",
  "agent": {
    "id": "claude-code",
    "raw": "claude-code",
    "strength": "declared"
  },
  "ci": {
    "name": "github-actions"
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

An `AI_AGENT` opt-out (`0`, `false`, `no`, `off` or empty, trimmed, any case) skips strong and weak markers and falls through to CI, terminal or pipe. Use `export AI_AGENT=0` in a tmux shell with leaked agent variables.

```sh
AI_AGENT=0 CLAUDECODE=1 node detect.ts
```

```json [Output]
{
  "reader": "pipe",
  "reason": "stdout not a TTY",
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

## Related

- [Detection and profile](/guide/detect), harness markers, `AI_AGENT` parsing and CI providers
- [Coding agents](/guide/agents), what the `agent` format prints
- [Wire the reader flags](/guide/flags#bad-reader-flags-and-verbose), inspect detection with `--verbose`
