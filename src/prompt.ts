import { FailureError, actionRequired, failure } from "./envelope.ts";
import { resolveIo } from "./io.ts";
import type { Detection, Env, Io, Missing, Profile, StdinLike } from "./types.ts";

/** What `ask` and `confirm` share: where a value can come from and what to say when none does. */
export interface PromptSpec {
  /** The field name, also its key in the `--input` object. */
  name: string;
  /** The question the prompt shows, such as `Account`. */
  message: string;
  profile: Profile;
  /** The flag that passes the value, such as `--account`. */
  flag?: string;
  /** The env variable that passes the value, such as `ACME_ACCOUNT`. */
  env?: string;
  /** The parsed `--input` object, from `readInput`. */
  input?: Readonly<Record<string, unknown>>;
  /** The command to run instead, for the action_required failure. */
  rerun?: string;
  /** The error code for the action_required failure. */
  code?: string;
  /** The action_required message; defaults to naming the flag or field. */
  required?: string;
  /** Writes pending output; called before the prompt writes anything. */
  flush?: () => void;
  /** Called with the flag when the default is used without asking, so the caller can say how to change it. */
  onDefault?: (flag: string | undefined) => void;
  io?: Partial<Io>;
}

export interface AskSpec extends PromptSpec {
  /** The value the caller parsed from `flag`. */
  value?: string;
  default?: string;
  choices?: readonly string[];
}

export interface ConfirmSpec extends PromptSpec {
  /** The value the caller parsed from `flag`: a boolean, or the typed name for `requireExact`. */
  value?: boolean | string;
  default?: boolean;
  /** Only this exact typed name confirms, and `--yes` is not enough. */
  requireExact?: string;
  /** What confirming does, such as `applies 2 safe fixes`: the reason on the `next` line `createOut` adds when the default answers. */
  reason?: string;
}

/** True for a terminal reader with stdin and stderr on a TTY. Does not check flags or format. */
export function canPrompt(detection: Detection): boolean {
  return detection.reader === "terminal" && detection.stdin.isTTY && detection.stderr.isTTY;
}

function canPromptWithProfile(profile: Profile): boolean {
  return profile.interactive && profile.format === "text" && canPrompt(profile.detection);
}

function usage(message: string, fix?: string): FailureError {
  return new FailureError(failure("usage", message, fix === undefined ? {} : { fix }));
}

function envOf(spec: PromptSpec): Env {
  return resolveIo(spec.io).env;
}

function source(spec: PromptSpec, step: "flag" | "input" | "env"): string {
  if (step === "flag") return spec.flag ?? spec.name;
  if (step === "input") return `--input ${spec.name}`;
  return spec.env ?? spec.name;
}

type Given<T> = { value: T; from: "flag" | "input" | "env" } | undefined;

function given(spec: PromptSpec, value: unknown): Given<unknown> {
  if (value !== undefined) return { value, from: "flag" };
  const fromInput =
    spec.input && Object.hasOwn(spec.input, spec.name) ? spec.input[spec.name] : undefined;
  if (fromInput !== undefined && fromInput !== null) return { value: fromInput, from: "input" };
  if (spec.env !== undefined) {
    const fromEnv = envOf(spec)[spec.env];
    if (fromEnv !== undefined && fromEnv !== "") return { value: fromEnv, from: "env" };
  }
  return undefined;
}

function missing(spec: PromptSpec, choices?: readonly string[]): FailureError {
  const entry: Missing = {
    field: spec.name,
    ...(spec.flag === undefined ? {} : { flag: spec.flag }),
    ...(spec.env === undefined ? {} : { env: spec.env }),
    ...(choices === undefined ? {} : { choices }),
  };
  const ways = [spec.flag, spec.env, `--input '{"${spec.name}": …}'`].filter(Boolean).join(", ");
  return actionRequired(spec.required ?? `${spec.flag ?? spec.name} is required.`, [entry], {
    ...(spec.code === undefined ? {} : { code: spec.code }),
    fix: `Pass it with ${ways}.`,
    ...(spec.rerun === undefined ? {} : { rerun: spec.rerun }),
  });
}

interface Session {
  /** Writes the question on stderr and resolves with the next line, or undefined once stdin ends. */
  question(text: string): Promise<string | undefined>;
  close(): void;
}

type OpenStream = NodeJS.ReadableStream & { readableEnded?: boolean; destroyed?: boolean };

/** True for a stream readline can read: the methods it calls, and not ended or destroyed. */
function isOpenStream(stdin: StdinLike): stdin is StdinLike & OpenStream {
  const s = stdin as Partial<OpenStream>; // The guard reads the fields it is checking for.
  return (
    typeof s.on === "function" &&
    typeof s.resume === "function" &&
    typeof s.pause === "function" &&
    typeof s.removeListener === "function" &&
    !s.readableEnded &&
    !s.destroyed
  );
}

const unread = new WeakMap<object, string[]>();

/** One readline session for a whole `ask` or `confirm`, so lines typed ahead survive a retry. */
async function session(spec: PromptSpec): Promise<Session> {
  const { createInterface } = await import("node:readline");
  const { stdin, stderr } = resolveIo(spec.io);
  // Lines one prompt read past its answer belong to the next prompt on the same stdin.
  const lines: string[] = unread.get(stdin) ?? [];
  unread.delete(stdin);
  const keep = (): void => {
    if (lines.length > 0) unread.set(stdin, lines);
  };
  if (!isOpenStream(stdin)) {
    return {
      question: (text) => {
        spec.flush?.();
        stderr.write(text);
        return Promise.resolve(lines.shift());
      },
      close: keep,
    };
  }
  const rl = createInterface({ input: stdin, terminal: false });
  let ended = false;
  let waiting: ((line: string | undefined) => void) | undefined;
  rl.on("line", (line) => {
    if (!waiting) return void lines.push(line);
    const resolve = waiting;
    waiting = undefined;
    resolve(line);
  });
  const endAnswers = (): void => {
    ended = true;
    waiting?.(undefined);
    waiting = undefined;
  };
  rl.on("close", endAnswers);
  // A stream error ends the answers; unhandled, readline would rethrow it outside the caller.
  rl.on("error", () => rl.close());
  // A destroyed stream emits `close` without `end`, and readline then never closes.
  const onClose = (): void => rl.close();
  stdin.on("close", onClose);
  return {
    question: (text) => {
      spec.flush?.();
      stderr.write(text);
      if (lines.length > 0) return Promise.resolve(lines.shift());
      if (ended) return Promise.resolve(undefined);
      return new Promise((resolve) => (waiting = resolve));
    },
    close: () => {
      stdin.removeListener("close", onClose);
      rl.close();
      keep();
    },
  };
}

function asText(spec: AskSpec, found: NonNullable<Given<unknown>>): string {
  const { value } = found;
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  throw usage(`${source(spec, found.from)} must be a string.`);
}

/** Resolves a value: flag, `--input`, env, a prompt when allowed, the default, else an action_required failure. */
export async function ask(spec: AskSpec): Promise<string> {
  const { choices } = spec;
  const found = given(spec, spec.value);
  if (found) {
    const value = asText(spec, found);
    if (choices && !choices.includes(value)) {
      const list = choices.join(", ");
      throw usage(
        `${source(spec, found.from)} ${value} is not one of: ${list}.`,
        `Pass one of: ${list}.`,
      );
    }
    return value;
  }
  if (canPromptWithProfile(spec.profile)) {
    const hint = [
      choices ? choices.join("/") : undefined,
      spec.default === undefined ? undefined : `default ${spec.default}`,
    ].filter(Boolean);
    const text = `? ${spec.message}${hint.length ? ` (${hint.join(", ")})` : ""}: `;
    const prompt = await session(spec);
    try {
      for (;;) {
        const answer = (await prompt.question(text))?.trim();
        if (answer === undefined) break;
        if (answer === "" && spec.default !== undefined) return spec.default;
        if (answer !== "" && (!choices || choices.includes(answer))) return answer;
      }
    } finally {
      prompt.close();
    }
  }
  if (spec.default !== undefined) {
    spec.onDefault?.(spec.flag);
    return spec.default;
  }
  throw missing(spec, choices);
}

const yes = /^(y|yes|true|1)$/i;
const no = /^(n|no|false|0)$/i;

function asBoolean(spec: ConfirmSpec, found: NonNullable<Given<unknown>>): boolean {
  const { value } = found;
  if (spec.requireExact !== undefined) {
    if (value === spec.requireExact) return true;
    if (value === false || (typeof value === "string" && no.test(value))) return false;
    throw usage(
      `${source(spec, found.from)} must be the exact name ${spec.requireExact}.`,
      `Pass ${spec.flag ?? spec.name} ${spec.requireExact}.`,
    );
  }
  if (typeof value === "boolean") return value;
  if (typeof value === "string" && yes.test(value)) return true;
  if (typeof value === "string" && no.test(value)) return false;
  const shown = typeof value === "string" || typeof value === "number" ? ` not ${value}` : "";
  throw usage(`${source(spec, found.from)} must be yes or no${shown ? "," + shown : ""}.`);
}

/** Resolves a yes or no: flag, `--input`, env, `--yes`, a prompt when allowed, the default, else action_required. */
export async function confirm(spec: ConfirmSpec): Promise<boolean> {
  const found = given(spec, spec.value);
  if (found) return asBoolean(spec, found);
  const exact = spec.requireExact;
  if (exact === undefined && spec.profile.yes) return true;
  if (canPromptWithProfile(spec.profile)) {
    const prompt = await session(spec);
    try {
      if (exact !== undefined) {
        const answer = await prompt.question(`? ${spec.message} Type ${exact} to confirm: `);
        // Literal, like a flag, `--input` or env value.
        if (answer !== undefined) return answer === exact;
      } else {
        const hint = spec.default === true ? "Y/n" : "y/N";
        // The design's `? Apply 2 safe fixes? (y/N) `; `reason` goes on the `next` line, not here.
        for (;;) {
          const answer = (await prompt.question(`? ${spec.message} (${hint}) `))?.trim();
          if (answer === undefined) break;
          if (answer === "") return spec.default ?? false;
          if (yes.test(answer)) return true;
          if (no.test(answer)) return false;
        }
      }
    } finally {
      prompt.close();
    }
  }
  // Only the typed name confirms a `requireExact` prompt, never a default.
  const fallback = exact !== undefined && spec.default === true ? undefined : spec.default;
  if (fallback !== undefined) {
    spec.onDefault?.(spec.flag);
    return fallback;
  }
  throw missing(spec);
}

function isReadable(stdin: StdinLike): stdin is StdinLike & AsyncIterable<unknown> {
  return typeof stdin[Symbol.asyncIterator] === "function";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readStdin(io?: Partial<Io>): Promise<string> {
  const { stdin } = resolveIo(io);
  const unreadable = usage("--input @- could not read stdin.");
  if (!isReadable(stdin)) throw unreadable;
  const chunks: Buffer[] = [];
  try {
    for await (const chunk of stdin) {
      if (typeof chunk === "string") chunks.push(Buffer.from(chunk));
      else if (chunk instanceof Uint8Array) chunks.push(Buffer.from(chunk));
      else throw unreadable;
    }
  } catch {
    // A stream error can include private input.
    throw unreadable;
  }
  return Buffer.concat(chunks).toString("utf8");
}

const inputFix = "Pass --input a JSON object, @file or @- for stdin.";

/** Reads `--input`: inline JSON, `@file`, or `@-` for stdin (read to the end only then); undefined when absent. */
export async function readInput(
  source: string | undefined,
  io?: Partial<Io>,
): Promise<Record<string, unknown> | undefined> {
  if (source === undefined) return undefined;
  if (source === "") throw usage("--input needs a value.", inputFix);
  let text = source;
  let from = "--input";
  if (source === "@-") {
    from = "--input @- (stdin)";
    text = await readStdin(io);
  } else if (source.startsWith("@")) {
    const path = source.slice(1);
    from = `--input ${source}`;
    try {
      const { readFile } = await import("node:fs/promises");
      text = await readFile(path, "utf8");
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw usage(`--input could not read ${path}: ${reason}`, inputFix);
    }
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    // Node's message quotes the input, which may hold secrets, so none of it is kept.
    throw usage(`${from} is not valid JSON.`, inputFix);
  }
  if (!isRecord(value)) throw usage(`${from} must be a JSON object.`, inputFix);
  return value;
}
