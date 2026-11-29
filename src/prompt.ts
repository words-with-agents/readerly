import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { FailureError, actionRequired, failure } from "./envelope.ts";
import { processIo } from "./io.ts";
import type { Env, Io, Missing, Profile } from "./types.ts";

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
  /** What confirming does, such as `applies 2 safe fixes`; shown in the prompt. */
  reason?: string;
}

/** True when a person can answer a prompt: a terminal reader on `text`, stdin and stderr TTYs, no `--no-input`. */
export function canPrompt(profile: Profile): boolean {
  const { detection } = profile;
  return (
    profile.interactive &&
    detection.reader === "terminal" &&
    profile.format === "text" &&
    detection.stdin.isTTY &&
    detection.stderr.isTTY
  );
}

function usage(message: string, fix?: string): FailureError {
  return new FailureError(failure("usage", message, fix === undefined ? {} : { fix }));
}

function envOf(spec: PromptSpec): Env {
  return spec.io?.env ?? processIo().env;
}

function source(spec: PromptSpec, step: "flag" | "input" | "env"): string {
  if (step === "flag") return spec.flag ?? spec.name;
  if (step === "input") return `--input ${spec.name}`;
  return spec.env ?? spec.name;
}

type Given<T> = { value: T; from: "flag" | "input" | "env" } | undefined;

function given(spec: PromptSpec, value: unknown): Given<unknown> {
  if (value !== undefined) return { value, from: "flag" };
  const fromInput = spec.input?.[spec.name];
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

/** One line from the person on `io.stdin`, with the question on `io.stderr`; undefined when stdin ends first. */
function question(spec: PromptSpec, text: string): Promise<string | undefined> {
  spec.flush?.();
  const rl = createInterface({
    input: (spec.io?.stdin ?? processIo().stdin) as NodeJS.ReadableStream,
    output: (spec.io?.stderr ?? processIo().stderr) as NodeJS.WritableStream,
    terminal: false,
  });
  return new Promise((resolve) => {
    let settled = false;
    rl.on("close", () => {
      if (!settled) {
        settled = true;
        resolve(undefined);
      }
    });
    rl.question(text, (answer) => {
      settled = true;
      rl.close();
      resolve(answer.trim());
    });
  });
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
  if (canPrompt(spec.profile)) {
    const hint = [
      choices ? choices.join("/") : undefined,
      spec.default === undefined ? undefined : `default ${spec.default}`,
    ].filter(Boolean);
    const text = `${spec.message}${hint.length ? ` (${hint.join(", ")})` : ""}: `;
    for (;;) {
      const answer = await question(spec, text);
      if (answer === undefined) break;
      if (answer === "" && spec.default !== undefined) return spec.default;
      if (answer !== "" && (!choices || choices.includes(answer))) return answer;
    }
  } else if (spec.default !== undefined) {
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
  throw usage(`${source(spec, found.from)} must be yes or no, not ${String(value)}.`);
}

/** Resolves a yes or no: flag, `--input`, env, `--yes`, a prompt when allowed, the default, else action_required. */
export async function confirm(spec: ConfirmSpec): Promise<boolean> {
  const found = given(spec, spec.value);
  if (found) return asBoolean(spec, found);
  const exact = spec.requireExact;
  if (exact === undefined && spec.profile.yes) return true;
  if (canPrompt(spec.profile)) {
    const reason = spec.reason ? ` This ${spec.reason}.` : "";
    if (exact !== undefined) {
      const answer = await question(spec, `${spec.message}${reason} Type ${exact} to confirm: `);
      if (answer !== undefined) return answer === exact;
    } else {
      const hint = spec.default === true ? "Y/n" : "y/N";
      for (;;) {
        const answer = await question(spec, `${spec.message}${reason} [${hint}] `);
        if (answer === undefined) break;
        if (answer === "") return spec.default ?? false;
        if (yes.test(answer)) return true;
        if (no.test(answer)) return false;
      }
    }
  } else if (spec.default !== undefined) {
    spec.onDefault?.(spec.flag);
    return spec.default;
  }
  throw missing(spec);
}

async function readStdin(io?: Partial<Io>): Promise<string> {
  const stdin = io?.stdin ?? processIo().stdin;
  if (!stdin[Symbol.asyncIterator]) throw usage("--input @- could not read stdin.");
  const chunks: Buffer[] = [];
  for await (const chunk of stdin as AsyncIterable<unknown>) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : Buffer.from(chunk as Uint8Array));
  }
  return Buffer.concat(chunks).toString("utf8");
}

const inputFix = "Pass --input a JSON object, @file or @- for stdin.";

/** Reads `--input`: inline JSON, `@file`, or `@-` for stdin (read to the end only then); undefined when absent. */
export async function readInput<T = Record<string, unknown>>(
  source: string | undefined,
  io?: Partial<Io>,
): Promise<T | undefined> {
  if (source === undefined) return undefined;
  if (source === "") throw usage("--input needs a value.", inputFix);
  let text = source;
  let from = `--input ${source.length > 40 ? `${source.slice(0, 40)}…` : source}`;
  if (source === "@-") {
    from = "--input @- (stdin)";
    text = await readStdin(io);
  } else if (source.startsWith("@")) {
    const path = source.slice(1);
    try {
      text = await readFile(path, "utf8");
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw usage(`--input could not read ${path}: ${reason}`, inputFix);
    }
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw usage(`${from} is not valid JSON: ${reason}`, inputFix);
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw usage(`${from} must be a JSON object.`, inputFix);
  }
  return value as T;
}
