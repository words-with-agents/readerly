// Layer 3: the console a command writes to. It collects what the command says and renders it once
// for the reader `resolveProfile` picked; renderers are pure, and only this module writes.
import type { AskSpec, ConfirmSpec } from "./prompt.ts";
import type {
  Counts,
  Detection,
  DiagnosticRecord,
  Io,
  Profile,
  Progress,
  Renderer,
  Status,
} from "./types.ts";

/** A diagnostic without its severity, for `out.error`, `out.warn` and `out.info`. */
export type DiagnosticInput = Omit<DiagnosticRecord, "severity">;

/** Context `createOut` fills in itself: the profile, `--input`, the streams, the flush and the default hook. */
type PromptContext = "profile" | "input" | "flush" | "onDefault" | "io";

/** The question part of a `confirm`; `createOut` supplies the rest. */
export type ConfirmQuestion = Omit<ConfirmSpec, PromptContext>;

/** The question part of an `ask`; `createOut` supplies the rest. */
export type AskQuestion = Omit<AskSpec, PromptContext>;

export interface OutOptions<Result extends object = object> {
  tool: string;
  command?: string;
  /** For jsonl's `version` record. */
  version?: string;
  /** Defaults to `${tool}.${command ?? "run"}/v1`. */
  schema?: string;
  argv?: readonly string[];
  /** Formats the tool accepts beyond the built-in four. */
  formats?: readonly string[];
  /** Replaces one format's renderer, such as fleet's `{ ok: false, error }` for json. */
  renderers?: Partial<Record<string, Renderer<Result>>>;
  /** Replaces every format's rendering, as Doctor does. */
  render?: Renderer<Result>["render"];
  /** Words after the counts on the verdict line, such as `in 212 files (0.8s)`. */
  summary?: (result: Partial<Result>, counts: Counts) => string | undefined;
  /** Rows the text renderer shows at a terminal before it hides the rest. Defaults to 50. */
  maxRows?: number;
  io?: Partial<Io>;
  /** Detection to use instead of detecting from `io`. */
  detection?: Detection;
}

export interface Verdict {
  status?: Status;
  /** Replaces `OutOptions.summary` for this run. */
  summary?: string;
}

export interface Out<Result extends object = object> {
  readonly profile: Profile;
  log(text: string): void;
  /** Only with `--verbose`, on stderr. */
  debug(text: string): void;
  error(d: string | DiagnosticInput): void;
  warn(d: string | DiagnosticInput): void;
  info(d: string | DiagnosticInput): void;
  diagnostic(d: DiagnosticRecord): void;
  /** Merges into the one result. */
  set(fields: Partial<Result>): void;
  next(command: string, reason?: string): void;
  /** Real progress on `text` only; a no-op elsewhere. */
  progress(label: string): Progress;
  confirm(question: ConfirmQuestion): Promise<boolean>;
  ask(question: AskQuestion): Promise<string>;
  /** The answer the tool rendered itself. */
  write(answer: string): void;
  /** Renders the failure and returns its exit code. */
  fail(error: unknown): number;
  /** Renders the run and returns its exit code: 0 ok, 1 failed, 2 action_required. */
  end(verdict?: Verdict): number;
}

export function createOut<Result extends object = object>(
  _options: OutOptions<Result>,
): Out<Result> {
  throw new Error("createOut is not implemented yet.");
}
