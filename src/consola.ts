import { formatWithOptions, stripVTControlCharacters } from "node:util";
import { detect } from "./detect.ts";
import { githubAnnotations } from "./github.ts";
import { processIo } from "./io.ts";
import type { Detection, Io, Severity, Writer } from "./types.ts";

/** A consola log object as reporters get it, by shape: readerly does not depend on consola. */
export interface ConsolaLogLike {
  type: string;
  /** consola's level: 0 for fatal and error, 1 for warn, 2 for log, 3 for info and the rest. */
  level: number;
  tag: string;
  args: unknown[];
  date: Date;
  /** The heading of a `box` log. */
  title?: string;
}

/**
 * A stream as consola hands it over. After `wrapStd`, `write` feeds back into consola and the real
 * one is `__write`, so the reporter writes through it as consola's own reporters do.
 */
export type ConsolaStream = Writer & { __write?: (chunk: string) => unknown };

/** A consola reporter, by shape. */
export interface ConsolaReporterLike {
  log(
    logObj: ConsolaLogLike,
    ctx: { options: { stdout?: ConsolaStream; stderr?: ConsolaStream } },
  ): void;
}

export interface ConsolaReporterOptions {
  /** Who reads the output; defaults to `detect()` over `io`. */
  detection?: Detection;
  /** The streams and env to fall back on; defaults to `processIo()`. */
  io?: Partial<Io>;
  /** The reporter a person and other CI get, such as consola's own. */
  fallback?: ConsolaReporterLike;
}

const severities = new Map<string, Severity>([
  ["fatal", "error"],
  ["error", "error"],
  ["warn", "warn"],
]);

/**
 * A consola reporter that writes one plain line per log, `type tag message`, for a coding agent and
 * for GitHub Actions, where `warn`, `error` and `fatal` also get a workflow command. Everyone else
 * gets `fallback`, or the plain line when there is none. Like consola's basic reporter, levels below
 * 2 (fatal, error, warn) go to stderr and the rest to stdout.
 */
export function consolaReporter(options: ConsolaReporterOptions = {}): ConsolaReporterLike {
  const { io = {}, fallback } = options;
  // detect() reads whatever `io` lacks from the process, the same way.
  const detection = options.detection ?? detect(io);
  const github = detection.reader === "ci" && detection.ci?.name === "github-actions";
  const own = detection.reader === "agent" || github ? undefined : fallback;
  let real: Io | undefined;
  const stream = (name: "stdout" | "stderr"): ConsolaStream =>
    io[name] ?? (real ??= processIo())[name];

  return {
    log(logObj, ctx) {
      if (own) return own.log(logObj, ctx);
      const message = formatArgs(logObj.args);
      const tag = stripVTControlCharacters(logObj.tag);
      let text =
        logObj.type === "box"
          ? [tag, stripVTControlCharacters(logObj.title ?? ""), message].filter(Boolean).join("\n")
          : [stripVTControlCharacters(logObj.type), tag, message].filter(Boolean).join(" ");
      const severity = severities.get(logObj.type);
      // A message from nosticsFormatter already carries its workflow command; a second would annotate twice.
      if (github && severity && !/^::(?:warning|error)(?: [^:=\s]+=[^\r\n]*)?::/m.test(text)) {
        const record = { severity, message, ...(tag && { code: tag }) };
        text += `\n${githubAnnotations([record]).trimEnd()}`;
      }
      const name = logObj.level < 2 ? "stderr" : "stdout";
      const target = ctx.options[name] ?? stream(name);
      if (target.__write) target.__write.call(target, `${text}\n`);
      else target.write(`${text}\n`);
    },
  };
}

/** consola's basic formatting without color, and with no blank lines. */
function formatArgs(args: readonly unknown[]): string {
  const text = formatWithOptions(
    { colors: false },
    ...args.map((arg) => (arg instanceof Error ? formatError(arg, 0) : arg)),
  );
  return stripVTControlCharacters(text)
    .split("\n")
    .filter((line) => line.trim())
    .join("\n");
}

/** An error as consola's basic reporter prints it: message, the stack frames indented, then its cause. */
function formatError(error: Error, depth: number): string {
  const indent = "  ".repeat(depth + 1);
  const frames = (error.stack ?? "")
    .split("\n")
    .slice(error.message.split("\n").length)
    .map((frame) => indent + frame.trim().replace("file://", ""));
  const prefix = depth > 0 ? `${"  ".repeat(depth)}[cause]: ` : "";
  const text = [prefix + error.message, ...frames].join("\n");
  const { cause } = error;
  if (cause === undefined) return text;
  const formattedCause =
    cause instanceof Error
      ? formatError(cause, depth + 1)
      : `${indent}[cause]: ${formatWithOptions({ colors: false }, cause)}`;
  return `${text}\n${formattedCause}`;
}
