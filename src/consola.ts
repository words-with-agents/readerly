import { formatWithOptions, stripVTControlCharacters } from "node:util";
import { detect } from "./detect.ts";
import { githubAnnotations } from "./github.ts";
import { processIo } from "./io.ts";
import { createOut, type Verdict } from "./out.ts";
import { quoteShellArg } from "./shell.ts";
import type { Detection, Io, Severity, Status, Writer } from "./types.ts";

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

function writeUnwrapped(target: ConsolaStream, chunk: string): void {
  if (target.__write) target.__write.call(target, chunk);
  else target.write(chunk);
}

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
      const { text: line, message, tag } = plainLine(logObj);
      let text = line;
      const severity = severities.get(logObj.type);
      // A message from nosticsFormatter already carries its workflow command; a second would annotate twice.
      if (github && severity && !/^::(?:warning|error)(?: [^:=\s]+=[^\r\n]*)?::/m.test(text)) {
        const record = { severity, message, ...(tag && { code: tag }) };
        text += `\n${githubAnnotations([record]).trimEnd()}`;
      }
      const name = logObj.level < 2 ? "stderr" : "stdout";
      writeUnwrapped(ctx.options[name] ?? stream(name), `${text}\n`);
    },
  };
}

export interface ConsolaCollectorOptions extends ConsolaReporterOptions {
  tool: string;
  command?: string;
  /** Where the agent's report points for every log line; each log is also written to it as a plain line. */
  full?: { path: string; write(chunk: string): unknown };
}

export interface ConsolaCollector {
  reporter: ConsolaReporterLike;
  /** Prints the report for an agent and returns the exit code: 0 ok, 1 failed, 2 action_required. */
  end: (verdict?: Verdict) => number;
}

interface LogGroup {
  severity: Severity;
  code: string | undefined;
  message: string;
  count: number;
}

const exitFor: Record<Status, number> = { ok: 0, failed: 1, action_required: 2 };

/** `2m 45s`, from the logs' own dates because only `src/io.ts` reads the clock. */
function span(ms: number): string {
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

/**
 * A consola reporter for a one-shot command. A coding agent gets nothing until `end()`, then one
 * report from `createOut`: a row per severity and code, the first paragraph of its first message with
 * `(+N more)`, and a `next:` line to `full` for the rest. Everyone else gets what `consolaReporter`
 * prints, live, and `end()` only returns the exit code.
 */
export function consolaCollector(options: ConsolaCollectorOptions): ConsolaCollector {
  const { tool, command, full, ...reporterOptions } = options;
  const detection = options.detection ?? detect(options.io ?? {});
  const live = consolaReporter({ ...reporterOptions, detection });
  const collecting = detection.reader === "agent";
  const groups = new Map<string, LogGroup>();
  let logs = 0;
  let lines = 0;
  let errors = 0;
  let first = Infinity;
  let last = -Infinity;

  return {
    reporter: {
      log(logObj, ctx) {
        const severity = severities.get(logObj.type);
        if (severity === "error") errors++;
        if (!collecting) return live.log(logObj, ctx);
        const { text, message, tag } = plainLine(logObj);
        full?.write(`${text}\n`);
        logs++;
        lines += text.split("\n").length;
        const time = logObj.date.getTime();
        first = Math.min(first, time);
        last = Math.max(last, time);
        if (severity === undefined) return;
        const paragraph =
          formatArgs(logObj.args, true)
            .trim()
            .split(/\n\s*\n/)[0] ?? "";
        const token = /^\[([^\]]+)\]\s*/.exec(paragraph);
        const code = token?.[1] ?? (tag || undefined);
        const key = `${severity}\0${code === undefined ? `message\0${message}` : `code\0${code}`}`;
        const group = groups.get(key);
        if (group) group.count++;
        else
          groups.set(key, {
            severity,
            code,
            message: token ? paragraph.slice(token[0].length) : paragraph,
            count: 1,
          });
      },
    },
    end: (verdict) => {
      if (!collecting) return exitFor[verdict?.status ?? (errors > 0 ? "failed" : "ok")];
      const real = processIo();
      const out = createOut({
        tool,
        detection,
        argv: ["--format", "agent"],
        ...(command === undefined ? {} : { command }),
        io: {
          get env() {
            return options.io?.env ?? real.env;
          },
          stdout: {
            write: (chunk) => writeUnwrapped(options.io?.stdout ?? real.stdout, chunk),
          },
        },
      });
      for (const { severity, code, message, count } of groups.values()) {
        out[severity]({
          ...(code === undefined ? {} : { code }),
          message: count > 1 ? `${message} (+${count - 1} more)` : message,
        });
      }
      if (full) {
        const path = full.path.startsWith("-") ? `./${full.path}` : full.path;
        out.next(`cat ${quoteShellArg(path)}`, `all ${lines} log lines`);
      }
      const summary =
        verdict?.summary ?? (logs > 0 ? `from ${logs} logs in ${span(last - first)}` : undefined);
      return out.end({
        ...(verdict?.status === undefined ? {} : { status: verdict.status }),
        ...(summary === undefined ? {} : { summary }),
      });
    },
  };
}

/** The plain line a log prints as, `type tag message`, and its parts. */
function plainLine(logObj: ConsolaLogLike): { text: string; message: string; tag: string } {
  const message = formatArgs(logObj.args);
  const tag = stripVTControlCharacters(logObj.tag);
  const text =
    logObj.type === "box"
      ? [tag, stripVTControlCharacters(logObj.title ?? ""), message].filter(Boolean).join("\n")
      : [stripVTControlCharacters(logObj.type), tag, message].filter(Boolean).join(" ");
  return { text, message, tag };
}

/** consola's basic formatting without color, and with no blank lines unless `blank`. */
function formatArgs(args: readonly unknown[], blank = false): string {
  const text = formatWithOptions(
    { colors: false },
    ...args.map((arg) => (arg instanceof Error ? formatError(arg, 0) : arg)),
  );
  const stripped = stripVTControlCharacters(text);
  return blank
    ? stripped
    : stripped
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
