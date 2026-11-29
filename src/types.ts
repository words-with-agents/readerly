// The shared contract every readerly module builds on. Types only: this file emits no code.
import type { styleText } from "node:util";

/** Environment variables, read at call time and never mutated. */
export type Env = Readonly<Record<string, string | undefined>>;

/** Who reads the output. */
export type Reader = "agent" | "ci" | "terminal" | "pipe";

/** The coding agent detected from the environment, and how sure the detection is. */
export interface AgentInfo {
  /** Registry slug, such as `claude-code` or `codex`. */
  id: string;
  /** The raw marker value, such as `AI_AGENT`'s. */
  raw?: string;
  version?: string;
  mode?: "agent" | "harness";
  /** `declared` from `AI_AGENT`, `strong` from a harness-only variable, `weak` from a shared one. */
  strength: "declared" | "strong" | "weak";
  sessionId?: string;
  effort?: string;
  /** A host that wraps the agent, such as T3 Code, and its thread. */
  wrapper?: { id: string; threadId?: string };
}

/** The result of `detect`: the reader, why, and the streams' TTY state. */
export interface Detection {
  reader: Reader;
  /** One line naming the signal that decided `reader`. */
  reason: string;
  agent?: AgentInfo;
  ci?: { name: string };
  stdout: { isTTY: boolean; columns?: number };
  stderr: { isTTY: boolean };
  stdin: { isTTY: boolean };
}

/** An output format; tools may add their own through `renderers`. */
export type Format = "text" | "agent" | "json" | "jsonl" | (string & {});

/** The shared flags `readerFlags` scans for, raw, plus the arguments it left. */
export interface ReaderFlags {
  format?: string;
  json: boolean;
  full: boolean;
  maxChars?: string;
  color?: boolean;
  noInput: boolean;
  yes: boolean;
  verbose: boolean;
  quiet: boolean;
  /** `--input` as given: inline JSON, `@file` or `@-`. */
  input?: string;
  rest: string[];
}

/** How much the tool says about itself on stderr. */
export type Verbosity = "quiet" | "normal" | "verbose";

/** Everything output depends on, resolved once from flags, env and detection. */
export interface Profile {
  format: Format;
  color: boolean;
  interactive: boolean;
  /** Character budget for the answer. */
  budget: number;
  full: boolean;
  yes: boolean;
  verbosity: Verbosity;
  annotations?: "github";
  detection: Detection;
  /** Why each decision came out as it did, for `--verbose`. */
  why: Record<"format" | "color" | "interactive" | "budget", string>;
}

/** One `node:util` `styleText` format, such as `bold` or `red`. */
export type StyleFormat = Exclude<Parameters<typeof styleText>[0], readonly unknown[]>;

/** Applies styles to text, or returns it unchanged when color is off. */
export type Style = (format: StyleFormat | readonly StyleFormat[], text: string) => string;

export type Severity = "error" | "warn" | "info";

/** One diagnostic, in the nostics shape plus a location. */
export interface DiagnosticRecord {
  severity: Severity;
  code?: string;
  message: string;
  why?: string;
  fix?: string;
  docs?: string;
  file?: string;
  line?: number;
  column?: number;
  endLine?: number;
  endColumn?: number;
  sources?: string[];
  data?: unknown;
}

/** The outcome of a command, as it appears in the JSON envelope. */
export type Status = "ok" | "failed" | "action_required";

/** An input the command needed and did not get, with the ways to pass it. */
export interface Missing {
  field: string;
  flag?: string;
  env?: string;
  choices?: readonly string[];
}

/** What went wrong: `usage` and `action_required` mean the caller changes the invocation. */
export type FailureKind = "usage" | "config" | "runtime" | "action_required";

/** A failure, ready to render in any format. */
export interface Failure {
  schema?: string;
  kind: FailureKind;
  status: Status;
  exitCode: number;
  error: {
    code?: string;
    message: string;
    why?: string;
    fix?: string;
    docs?: string;
    file?: string;
  };
  missing?: Missing[];
  /** The command to run instead. */
  rerun?: string;
}

/** The part of a writable stream readerly uses. */
export interface Writer {
  write(chunk: string): unknown;
  isTTY?: boolean;
  columns?: number;
}

/** The part of stdin readerly uses. */
export interface StdinLike {
  isTTY?: boolean;
  [Symbol.asyncIterator]?(): AsyncIterator<unknown>;
}

/** The process boundary: env, streams and clock. `processIo()` gives the real one; tests pass fakes. */
export interface Io {
  env: Env;
  stdout: Writer;
  stderr: Writer;
  stdin: StdinLike;
  now(): number;
}

/** Anything that accepts diagnostics, such as `createOut`'s console. */
export interface DiagnosticSink {
  diagnostic(d: DiagnosticRecord): void;
}

/** How far a long step has got; bytes, when known, drive the share and the time left. */
export interface ProgressUpdate {
  done: number;
  total: number;
  doneBytes?: number;
  totalBytes?: number;
}

/** A live progress line on stderr. */
export interface Progress {
  update(progress: ProgressUpdate): void;
  stop(): void;
}
