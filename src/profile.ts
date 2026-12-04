import { colorDecision } from "./color.ts";
import { detect } from "./detect.ts";
import { DEFAULT_REPORT_BUDGET } from "./budget.ts";
import { FailureError, failure } from "./envelope.ts";
import { readerFlags } from "./flags.ts";
import { processIo } from "./io.ts";
import type { Detection, Env, Format, Profile, ReaderFlags, Verbosity } from "./types.ts";

export { readerFlags } from "./flags.ts";

export interface ProfileInput {
  /** The tool's name, which names its `<TOOL>_FORMAT` variable. */
  tool: string;
  flags?: ReaderFlags;
  argv?: readonly string[];
  detection?: Detection;
  env?: Env;
  /** Formats the tool renders beyond `text`, `agent`, `json` and `jsonl`. */
  formats?: readonly string[];
}

const builtinFormats = ["text", "agent", "json", "jsonl"] as const;

/** The variable that sets a tool's format: `vite-doctor` reads `VITE_DOCTOR_FORMAT`. */
export function formatEnvName(tool: string): string {
  return `${tool.toUpperCase().replace(/[^A-Z0-9]/g, "_")}_FORMAT`;
}

function pickFormat(
  flags: ReaderFlags,
  env: Env,
  envName: string,
  valid: readonly string[],
  detection: Detection,
): { format: Format; why: string } {
  const list = valid.join(", ");
  if (flags.format !== undefined) {
    if (!valid.includes(flags.format)) {
      const given =
        flags.format === "" ? "--format needs a value" : `--format ${flags.format} is not a format`;
      throw new FailureError(
        failure("usage", `${given}. Use one of: ${list}.`, {
          fix: `Pass --format with one of: ${list}.`,
        }),
      );
    }
    return { format: flags.format, why: "--format" };
  }
  if (flags.json) return { format: "json", why: "--json" };
  const fromEnv = env[envName];
  let ignored = "";
  if (fromEnv) {
    if (valid.includes(fromEnv)) return { format: fromEnv, why: envName };
    ignored = `${envName}=${fromEnv} ignored, not one of ${list}; `;
  }
  const format = detection.reader === "agent" ? "agent" : "text";
  return { format, why: `${ignored}detected ${detection.reader} (${detection.reason})` };
}

function pickBudget(
  flags: ReaderFlags,
  format: Format,
  detection: Detection,
): { budget: number; why: string } {
  if (
    flags.maxChars !== undefined &&
    !(/^[1-9]\d*$/.test(flags.maxChars) && Number.isSafeInteger(Number(flags.maxChars)))
  ) {
    const given =
      flags.maxChars === ""
        ? "--max-chars needs a value"
        : /^[1-9]\d*$/.test(flags.maxChars)
          ? `--max-chars ${flags.maxChars} is over ${Number.MAX_SAFE_INTEGER}`
          : `--max-chars ${flags.maxChars} is not a positive integer`;
    throw new FailureError(
      failure("usage", `${given}.`, {
        fix: "Pass --max-chars with a positive integer, such as --max-chars 8000.",
      }),
    );
  }
  if (flags.full) return { budget: Infinity, why: "--full" };
  if (flags.maxChars !== undefined) return { budget: Number(flags.maxChars), why: "--max-chars" };
  if (format === "agent") return { budget: DEFAULT_REPORT_BUDGET, why: "format agent" };
  if (format === "text" && detection.reader === "agent") {
    return { budget: DEFAULT_REPORT_BUDGET, why: "agent reader on text" };
  }
  return { budget: Infinity, why: `no budget for ${detection.reader} on ${format}` };
}

function pickInteractive(
  flags: ReaderFlags,
  format: Format,
  detection: Detection,
): { interactive: boolean; why: string } {
  const no = (why: string) => ({ interactive: false, why });
  if (detection.reader !== "terminal") return no(`reader is ${detection.reader}`);
  if (format !== "text") return no(`format ${format}`);
  if (flags.noInput) return no("--no-input");
  if (!detection.stdin.isTTY) return no("stdin is not a TTY");
  if (!detection.stderr.isTTY) return no("stderr is not a TTY");
  return { interactive: true, why: "terminal with stdin and stderr on a TTY" };
}

function pickVerbosity(flags: ReaderFlags): Verbosity {
  if (flags.verbose) return "verbose";
  return flags.quiet ? "quiet" : "normal";
}

/** Resolves flags, env and detection into the profile; throws a usage `FailureError` on a bad `--format` or `--max-chars`. */
export function resolveProfile(input: ProfileInput): Profile {
  const env = input.env ?? processIo().env;
  const flags = input.flags ?? readerFlags(input.argv ?? []);
  const detection = input.detection ?? detect({ env });
  const valid = [...builtinFormats, ...(input.formats ?? [])];

  const format = pickFormat(flags, env, formatEnvName(input.tool), valid, detection);
  const budget = pickBudget(flags, format.format, detection);
  const interactive = pickInteractive(flags, format.format, detection);
  const color =
    format.format === "agent" || format.format === "json" || format.format === "jsonl"
      ? { enabled: false, why: `format ${format.format}` }
      : colorDecision({ flag: flags.color, env, isTTY: detection.stdout.isTTY });

  const profile: Profile = {
    format: format.format,
    color: color.enabled,
    interactive: interactive.interactive,
    budget: budget.budget,
    full: flags.full,
    yes: flags.yes,
    verbosity: pickVerbosity(flags),
    detection,
    why: {
      format: format.why,
      color: color.why,
      interactive: interactive.why,
      budget: budget.why,
    },
  };
  if (
    detection.reader === "ci" &&
    detection.ci?.name === "github-actions" &&
    format.format === "text"
  ) {
    profile.annotations = "github";
  }
  return profile;
}
