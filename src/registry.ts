import type { Env } from "./types.ts";

/** An env var that marks a harness: a bare name means set and not falsy, a tuple means equal to the value. */
export type Marker = string | readonly [name: string, value: string];

/** One harness: how `AI_AGENT` names it, its markers, and the env vars that carry its session, effort and version. */
export interface HarnessRow {
  /** Same slug as the `@loadsheet/harnesses` adapter where one exists. */
  id: string;
  /** `AI_AGENT` prefixes; the longest one followed by `_`, `-` or the end wins. */
  prefix?: string | readonly string[];
  /** Set only while a model runs the command. */
  strong?: readonly Marker[];
  /** Can sit in a human shell, so they count only off a TTY and outside CI. */
  weak?: readonly Marker[];
  session?: string;
  effort?: string;
  version?: string;
  /** False when the markers come from source or docs, not a live run. */
  verified?: boolean;
}

/** The known harnesses. Every strong marker is checked before any weak one, so row order only breaks ties within a tier. */
export const harnesses: readonly HarnessRow[] = [
  {
    id: "claude-code",
    prefix: "claude-code",
    strong: ["CLAUDECODE"],
    session: "CLAUDE_CODE_SESSION_ID",
    effort: "CLAUDE_EFFORT",
  },
  {
    id: "codex",
    prefix: "codex",
    strong: ["CODEX_THREAD_ID", "CODEX_SANDBOX", "CODEX_CI"],
    session: "CODEX_THREAD_ID",
    version: "CODEX_VERSION",
  },
  { id: "gemini", prefix: "gemini", strong: ["GEMINI_CLI"], verified: false },
  { id: "cline", prefix: "cline", strong: ["CLINE_ACTIVE"], verified: false },
  { id: "opencode", prefix: "opencode", strong: ["OPENCODE"], session: "OPENCODE_SESSION_ID" },
  {
    id: "cursor",
    prefix: "cursor",
    strong: ["CURSOR_AGENT", ["CURSOR_EXTENSION_HOST_ROLE", "agent-exec"]],
    weak: ["CURSOR_TRACE_ID"],
    session: "CURSOR_CONVERSATION_ID",
  },
  { id: "augment", prefix: "augment", strong: ["AUGMENT_AGENT"], verified: false },
  {
    id: "amp",
    prefix: "amp",
    strong: ["AMP_CURRENT_THREAD_ID"],
    session: "AMP_CURRENT_THREAD_ID",
    verified: false,
  },
  { id: "copilot", prefix: "github_copilot", verified: false },
  {
    id: "grok",
    prefix: "grok",
    weak: ["GROK_SESSION_ID", "GROK_AGENT_ID"],
    session: "GROK_SESSION_ID",
    verified: false,
  },
  { id: "kiro", prefix: "kiro", weak: [["TERM_PROGRAM", "kiro"]], verified: false },
  { id: "goose", prefix: "goose", weak: ["GOOSE_TERMINAL"], verified: false },
  { id: "replit", prefix: "replit", weak: ["REPL_ID"], verified: false },
  { id: "windsurf", prefix: "windsurf", weak: ["WINDSURF_CASCADE_TERMINAL"], verified: false },
  { id: "pi", prefix: "pi", verified: false },
  { id: "t3-code", prefix: "t3-code", weak: ["T3CODE_THREAD_ID"], session: "T3CODE_THREAD_ID" },
];

const falsy = new Set(["", "0", "false", "no", "off"]);

/** True when the value is unset or one of `0`, `false`, `no`, `off` or empty, trimmed and in any case. */
export function isFalsy(value: string | undefined): boolean {
  return value === undefined || falsy.has(value.trim().toLowerCase());
}

/** Whether the env carries the marker. */
export function hasMarker(env: Env, marker: Marker): boolean {
  if (typeof marker === "string") return !isFalsy(env[marker]);
  return env[marker[0]]?.trim() === marker[1];
}
