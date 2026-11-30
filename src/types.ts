// The shared contract every readerly module builds on. Types only: this file emits no code.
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

/** A foreground color name, as `node:util` `styleText` takes it. */
type ForegroundColor =
  | "black"
  | "blackBright"
  | "blue"
  | "blueBright"
  | "cyan"
  | "cyanBright"
  | "gray"
  | "green"
  | "greenBright"
  | "grey"
  | "magenta"
  | "magentaBright"
  | "red"
  | "redBright"
  | "white"
  | "whiteBright"
  | "yellow"
  | "yellowBright";

/** One style, such as `bold`, `red`, `bgBlue` or `#ff8800`: the formats `node:util` `styleText` takes. */
export type StyleFormat =
  | ForegroundColor
  | `bg${Capitalize<ForegroundColor>}`
  | "blink"
  | "bold"
  | "dim"
  | "doubleunderline"
  | "framed"
  | "hidden"
  | "inverse"
  | "italic"
  | "none"
  | "overlined"
  | "reset"
  | "strikethrough"
  | "underline"
  | `#${string}`;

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
// ── Layer 3 contract, appended to src/types.ts ─────────────────────────

/** One thing the command said, in call order. */
export type Entry =
  | { type: "diagnostic"; diagnostic: DiagnosticRecord }
  | { type: "log"; message: string }
  | { type: "next"; command: string; reason?: string };

/** Errors, warnings and infos among the diagnostics. */
export interface Counts {
  error: number;
  warn: number;
  info: number;
}

/** Everything a renderer needs to write the answer; renderers never write themselves. */
export interface RunState<Result extends object = object> {
  tool: string;
  command?: string;
  /** The tool's version, for jsonl's `version` record. */
  version?: string;
  /** `acme.check/v1` unless the tool sets one. */
  schema: string;
  /** The invocation without reader flags, such as `acme check`, for footers and `rerun`. */
  rerun: string;
  /** In call order. In a `tail` part, only the entries added since the last flush. */
  entries: readonly Entry[];
  /** Counts over every diagnostic so far, in any part. */
  counts: Counts;
  result: Partial<Result>;
  status: Status;
  /** Words after the counts, such as `in 212 files (0.8s)`. */
  summary?: string;
  /** Set by `out.fail` and by a bad reader flag. */
  failure?: Failure;
  /** Text the tool rendered itself with `out.write`. In a `tail` part, only when written since the last flush. */
  answer?: string;
  /**
   * `whole` at `end()` when nothing was printed early. Before the first prompt the core renders
   * the `head`; before each later prompt with something new, and at `end()`, a `tail`.
   */
  part: "whole" | "head" | "tail";
  /** In a `tail` part, what the last flush showed, so a renderer can repeat a verdict that changed. */
  before?: { counts: Counts; status: Status; summary?: string };
}

export interface RenderContext {
  profile: Profile;
  style: Style;
  /** Rows the text renderer shows before a `hidden` line; Infinity in CI, pipes and with `--full`. */
  maxRows: number;
}

/** What to write; the core writes stdout first, then stderr. */
export interface Chunk {
  stdout?: string;
  stderr?: string;
}

export interface Renderer<Result extends object = object> {
  /** Called as each entry arrives: jsonl's records, text's logs. */
  entry?(entry: Entry, run: RunState<Result>, ctx: RenderContext): Chunk | undefined;
  render(run: RunState<Result>, ctx: RenderContext): Chunk;
}
