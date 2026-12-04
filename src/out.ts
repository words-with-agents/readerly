// Layer 3: the console a command writes to. It collects what the command says and renders it once
// for the reader `resolveProfile` picked; renderers are pure, and only this module writes.
import { createStyle } from "./color.ts";
import { detect } from "./detect.ts";
import { FailureError, toFailure } from "./envelope.ts";
import { readerFlags } from "./flags.ts";
import { processIo } from "./io.ts";
import { resolveProfile } from "./profile.ts";
import { createProgress } from "./progress.ts";
import { ask, confirm, readInput, type AskSpec, type ConfirmSpec } from "./prompt.ts";
import { agentRenderer } from "./renderers/agent.ts";
import { jsonRenderer } from "./renderers/json.ts";
import { jsonlRenderer } from "./renderers/jsonl.ts";
import { textRenderer } from "./renderers/text.ts";
import { withFlag } from "./verdict.ts";
import type {
  Chunk,
  Counts,
  Detection,
  DiagnosticRecord,
  Entry,
  Failure,
  Io,
  Profile,
  Progress,
  ReaderFlags,
  RenderContext,
  Renderer,
  RunState,
  Severity,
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
  /**
   * Routes readerly output to stderr and leaves stdout to the tool. Suppresses verbose output
   * in `json` and `jsonl` so stderr stays parseable. The format, color and budget still follow
   * the reader.
   */
  stderrOnly?: boolean;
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
  /** Only with `--verbose`, on stderr, except in `stderrOnly` JSON and JSONL. */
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

const builtins: Record<string, Renderer> = {
  text: textRenderer,
  agent: agentRenderer,
  json: jsonRenderer,
  jsonl: jsonlRenderer,
};

const exitFor: Record<Status, number> = { ok: 0, failed: 1, action_required: 2 };

/** A table's own entry for `format`, so a format named `toString` finds no inherited method. */
function own<T>(table: Partial<Record<string, T>> | undefined, format: string): T | undefined {
  return table && Object.hasOwn(table, format) ? table[format] : undefined;
}

/** The streams and clock from `partial`, falling back to the process when each is first read. */
function resolveIo(partial: Partial<Io> = {}): Io {
  const real = processIo();
  return {
    get env() {
      return partial.env ?? real.env;
    },
    get stdout() {
      return partial.stdout ?? real.stdout;
    },
    get stderr() {
      return partial.stderr ?? real.stderr;
    },
    get stdin() {
      return partial.stdin ?? real.stdin;
    },
    now: () => (partial.now ? partial.now() : real.now()),
  };
}

const shellSafe = /^[\w@%+=:,./-]+$/;

function quote(arg: string): string {
  return shellSafe.test(arg) ? arg : `'${arg.replaceAll("'", "'\\''")}'`;
}

/** Resolves the profile; a bad reader flag becomes a stored failure and a profile without that flag. */
function profileFor(
  base: Omit<Parameters<typeof resolveProfile>[0], "flags">,
  flags: ReaderFlags,
): { profile: Profile; failure?: Failure } {
  try {
    return { profile: resolveProfile({ ...base, flags }) };
  } catch (error) {
    if (!(error instanceof FailureError)) throw error;
    for (const drop of [["maxChars"], ["format"], ["format", "maxChars"]] as const) {
      const fallback: ReaderFlags = { ...flags };
      for (const key of drop) delete fallback[key];
      try {
        return { profile: resolveProfile({ ...base, flags: fallback }), failure: error.failure };
      } catch {
        // That flag was fine; the next fallback drops the other.
      }
    }
    throw error;
  }
}

const noProgress: Progress = { update() {}, stop() {} };

/** What every step of a run shares: the reader's setup, then what the run has said and shown. */
interface OutState<Result extends object> {
  options: OutOptions<Result>;
  io: Io;
  flags: ReaderFlags;
  profile: Profile;
  /** The reader flag `resolveProfile` rejected; prompts refuse to run after one. */
  rejected: Failure | undefined;
  renderer: Renderer<Result>;
  ctx: RenderContext;
  rerun: string;
  schema: string;
  verbose: boolean;
  quietText: boolean;
  entries: Entry[];
  counts: Counts;
  result: Partial<Result>;
  failure: Failure | undefined;
  answer: string | undefined;
  /** Entries already printed before a prompt; undefined until the first prompt. */
  head: number | undefined;
  /** Whether `write` was called since the last prompt's flush. */
  answered: boolean;
  /** What the last flush showed, so the tail can tell what changed. */
  before: RunState["before"];
  finished: boolean;
  explained: boolean;
  input: Promise<Readonly<Record<string, unknown>> | undefined> | undefined;
}

/** Detects the reader, resolves the profile and picks the renderer, before anything is said. */
function setup<Result extends object>(options: OutOptions<Result>): OutState<Result> {
  const io = resolveIo(options.io);
  const flags = readerFlags(options.argv ?? []);
  const detection =
    options.detection ??
    detect({ env: io.env, stdout: io.stdout, stderr: io.stderr, stdin: io.stdin });
  const resolved = profileFor(
    {
      tool: options.tool,
      detection,
      env: io.env,
      ...(options.formats === undefined ? {} : { formats: options.formats }),
    },
    flags,
  );
  const { profile } = resolved;
  const { format } = profile;
  const renderer: Renderer<Result> | undefined = options.render
    ? { render: options.render }
    : (own(options.renderers, format) ?? own(builtins, format));
  if (!renderer) throw new Error(`No renderer for format ${format}.`);

  const command = [options.tool, ...(options.command === undefined ? [] : [options.command])];
  return {
    options,
    io,
    flags,
    profile,
    rejected: resolved.failure,
    renderer,
    ctx: {
      profile,
      style: createStyle(profile.color),
      maxRows:
        detection.reader === "terminal" && format === "text" && !profile.full
          ? (options.maxRows ?? 50)
          : Infinity,
    },
    rerun: [...command, ...flags.rest.map(quote)].join(" "),
    schema: options.schema ?? `${options.tool}.${options.command ?? "run"}/v1`,
    verbose:
      profile.verbosity === "verbose" &&
      !(options.stderrOnly && (format === "json" || format === "jsonl")),
    quietText: profile.verbosity === "quiet" && format === "text",
    entries: [],
    counts: { error: 0, warn: 0, info: 0 },
    result: {},
    failure: resolved.failure,
    answer: undefined,
    head: undefined,
    answered: false,
    before: undefined,
    finished: false,
    explained: false,
    input: undefined,
  };
}

function explain(state: OutState<object>): void {
  const { profile } = state;
  if (!state.verbose || state.explained) return;
  state.explained = true;
  const lines = (["format", "color", "interactive", "budget"] as const).map(
    (key) => `${key}: ${String(profile[key])} (${profile.why[key]})\n`,
  );
  state.io.stderr.write(lines.join(""));
}

function emit(state: OutState<object>, chunk: Chunk | undefined): void {
  if (!chunk || (!chunk.stdout && !chunk.stderr)) return;
  if (chunk.stdout)
    (state.options.stderrOnly ? state.io.stderr : state.io.stdout).write(chunk.stdout);
  explain(state);
  if (chunk.stderr) state.io.stderr.write(chunk.stderr);
}

/** `live` is for `renderer.entry`: the entries uncopied and no summary, so collecting stays linear. */
function snapshot<Result extends object>(
  state: OutState<Result>,
  part: RunState["part"],
  verdict?: Verdict,
  live = false,
): RunState<Result> {
  const { options, entries, counts, result } = state;
  const status = state.failure?.status ?? verdict?.status ?? (counts.error > 0 ? "failed" : "ok");
  // A failure has no verdict line, and a summary that threw must not stop `fail` reporting it.
  const summary =
    live || state.failure
      ? undefined
      : (verdict?.summary ?? options.summary?.(result, { ...counts }));
  const shownAnswer = part === "tail" && !state.answered ? undefined : state.answer;
  return {
    tool: options.tool,
    ...(options.command === undefined ? {} : { command: options.command }),
    ...(options.version === undefined ? {} : { version: options.version }),
    schema: state.schema,
    rerun: state.rerun,
    entries: part === "tail" ? entries.slice(state.head) : live ? entries : entries.slice(),
    counts: { ...counts },
    result: { ...result },
    status,
    ...(summary === undefined ? {} : { summary }),
    ...(state.failure === undefined ? {} : { failure: state.failure }),
    ...(shownAnswer === undefined ? {} : { answer: shownAnswer }),
    ...(part === "tail" && state.before !== undefined ? { before: state.before } : {}),
    part,
  };
}

function add(state: OutState<object>, entry: Entry): void {
  const { entries, counts, renderer } = state;
  if (entry.type === "diagnostic") counts[entry.diagnostic.severity]++;
  const muted =
    entry.type === "log" || (entry.type === "diagnostic" && entry.diagnostic.severity === "info");
  if (state.quietText && muted) return;
  entries.push(entry);
  if (!renderer.entry) return;
  let chunk: Chunk | undefined;
  try {
    chunk = renderer.entry(
      entry,
      snapshot(state, state.head === undefined ? "whole" : "tail", undefined, true),
      state.ctx,
    );
  } catch (error) {
    // An entry that can't be rendered was never said: take it back so `fail` starts clean.
    entries.pop();
    if (entry.type === "diagnostic") counts[entry.diagnostic.severity]--;
    throw error;
  }
  emit(state, chunk);
}

function diagnosticOf(severity: Severity, d: string | DiagnosticInput): DiagnosticRecord {
  return Object.assign({ severity }, typeof d === "string" ? { message: d } : d, { severity });
}

function addNext(state: OutState<object>, command: string, reason?: string): void {
  add(state, { type: "next", command, ...(reason === undefined ? {} : { reason }) });
}

/** Before each prompt: prints what is new since the last one, the first time as the `head`. */
function flush(state: OutState<object>): void {
  if (state.head !== undefined && state.entries.length === state.head && !state.answered) return;
  const shown = snapshot(state, state.head === undefined ? "head" : "tail");
  const chunk = state.renderer.render(shown, state.ctx);
  state.head = state.entries.length;
  state.answered = false;
  state.before = {
    counts: shown.counts,
    status: shown.status,
    ...(shown.summary === undefined ? {} : { summary: shown.summary }),
  };
  emit(state, chunk);
}

function finish(state: OutState<object>, verdict?: Verdict): number {
  if (state.finished) throw new Error("out.end or out.fail was already called.");
  const shown = snapshot(state, state.head === undefined ? "whole" : "tail", verdict);
  const chunk = state.renderer.render(shown, state.ctx);
  // Only a render that succeeded finishes the run, so a throwing `end` can still `fail`.
  state.finished = true;
  emit(state, chunk);
  return state.failure ? state.failure.exitCode : exitFor[shown.status];
}

/** The context a prompt needs; `--input` is read only when the caller has no flag value. */
async function prompted(
  state: OutState<object>,
  question: ConfirmQuestion | AskQuestion,
): Promise<Pick<ConfirmSpec, "profile" | "input" | "io" | "flush">> {
  const { io, profile } = state;
  // A rejected reader flag ends the run with exit 2; nothing may be confirmed before that.
  if (state.rejected) throw new FailureError(state.rejected);
  const given =
    question.value === undefined
      ? await (state.input ??= readInput(state.flags.input, io))
      : undefined;
  return {
    profile,
    ...(given === undefined ? {} : { input: given }),
    io,
    flush: () => flush(state),
  };
}

async function confirmFor(state: OutState<object>, question: ConfirmQuestion): Promise<boolean> {
  const { flag, requireExact } = question;
  const step =
    flag === undefined
      ? undefined
      : withFlag(state.rerun, requireExact === undefined ? flag : `${flag} ${quote(requireExact)}`);
  return confirm({
    ...(step === undefined ? {} : { rerun: step }),
    ...question,
    ...(await prompted(state, question)),
    onDefault: () => {
      // A default of yes already did what the flag would; only a default of no leaves a step.
      if (step !== undefined && question.default !== true) addNext(state, step, question.reason);
    },
  });
}

async function askFor(state: OutState<object>, question: AskQuestion): Promise<string> {
  const step =
    question.flag === undefined
      ? undefined
      : withFlag(state.rerun, `${question.flag} <${question.name}>`);
  return ask({
    ...(step === undefined ? {} : { rerun: step }),
    ...question,
    ...(await prompted(state, question)),
    onDefault: () => {
      if (step !== undefined) addNext(state, step);
    },
  });
}

/** The console a command writes to: collects what it says and renders it once for the reader. */
export function createOut<Result extends object = object>(
  options: OutOptions<Result>,
): Out<Result> {
  const state = setup(options);
  const { io, profile } = state;
  const say =
    (severity: Severity) =>
    (d: string | DiagnosticInput): void =>
      add(state, { type: "diagnostic", diagnostic: diagnosticOf(severity, d) });
  return {
    profile,
    log(text) {
      add(state, { type: "log", message: text });
    },
    debug(text) {
      if (!state.verbose) return;
      explain(state);
      io.stderr.write(`${text}\n`);
    },
    error: say("error"),
    warn: say("warn"),
    info: say("info"),
    diagnostic(d) {
      add(state, { type: "diagnostic", diagnostic: d });
    },
    set(fields) {
      Object.assign(state.result, fields);
    },
    next(command, reason) {
      addNext(state, command, reason);
    },
    progress(label) {
      if (profile.format !== "text" || profile.verbosity === "quiet") return noProgress;
      explain(state);
      return createProgress(label, { stderr: io.stderr, now: () => io.now() });
    },
    confirm: (question) => confirmFor(state, question),
    ask: (question) => askFor(state, question),
    write(text) {
      state.answer = text;
      state.answered = true;
    },
    fail(error) {
      state.failure ??= toFailure(error);
      return finish(state);
    },
    end(verdict) {
      return finish(state, verdict);
    },
  };
}
