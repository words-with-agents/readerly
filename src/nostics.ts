import { createStyle } from "./color.ts";
import { githubAnnotations } from "./github.ts";
import { row } from "./renderers/agent.ts";
import { rowTree } from "./renderers/text.ts";
import type { Detection, DiagnosticRecord, DiagnosticSink, Severity, Style } from "./types.ts";

/** A nostics `Diagnostic` or its `toJSON()`, by shape: readerly does not depend on nostics. */
export interface DiagnosticLike {
  name?: string;
  code?: string;
  message?: string;
  why?: string;
  fix?: string;
  docs?: string;
  /** Locations in `file:line:column` form; the first becomes the record's location. */
  sources?: readonly string[];
  data?: unknown;
}

/** The `console` method a nostics reporter call names, as nostics' console reporter takes it. */
export type NosticsMethod = "log" | "warn" | "error";

const severities: Record<NosticsMethod, Severity> = { error: "error", warn: "warn", log: "info" };

const parseSource = (source: string): Pick<DiagnosticRecord, "file" | "line" | "column"> => {
  const match = /^(.+?):(\d+)(?::(\d+))?$/.exec(source);
  if (!match) return { file: source };
  const [, file = source, line, column] = match;
  return { file, line: Number(line), ...(column === undefined ? {} : { column: Number(column) }) };
};

/**
 * A nostics diagnostic as a record: `code` from `code` or `name`, `message` from `why`, the first
 * source as the location. nostics has no level, so the severity is given and defaults to `warn`,
 * the console reporter's default.
 */
export function fromNostics(d: DiagnosticLike, severity: Severity = "warn"): DiagnosticRecord {
  const message = d.message ?? d.why ?? "";
  const code = d.code ?? d.name;
  return {
    severity,
    ...(code === undefined ? {} : { code }),
    message,
    ...(d.why === undefined || d.why === message ? {} : { why: d.why }),
    ...(d.fix === undefined ? {} : { fix: d.fix }),
    ...(d.docs === undefined ? {} : { docs: d.docs }),
    ...(d.sources?.[0] === undefined ? {} : parseSource(d.sources[0])),
    ...(d.sources === undefined ? {} : { sources: [...d.sources] }),
    ...(d.data === undefined ? {} : { data: d.data }),
  };
}

/**
 * A nostics reporter that hands each diagnostic to `sink`. The per-call `method` sets the severity
 * the way nostics' console reporter routes it: `error` to error, `warn` to warn, `log` to info.
 */
export function nosticsReporter(
  sink: DiagnosticSink,
): (d: DiagnosticLike, options?: { method?: NosticsMethod }) => void {
  return (d, options) => sink.diagnostic(fromNostics(d, severities[options?.method ?? "warn"]));
}

/**
 * Renders one diagnostic for the reader `detection` names, as a string for a logger that prints the
 * level itself, such as consola: no severity word, and no trailing newline. An agent gets one plain
 * line, with `why` and `docs` when the diagnostic has them; CI on GitHub Actions gets the text tree and a `::warning` or `::error` command; everyone else
 * gets the text tree with its `see` branch, styled when `style` is given.
 */
export function nosticsFormatter(
  detection: Detection,
  style?: Style,
): (d: DiagnosticLike, options?: { method?: NosticsMethod }) => string {
  const github = detection.reader === "ci" && detection.ci?.name === "github-actions";
  return (d, options) => {
    const record = fromNostics(d, severities[options?.method ?? "warn"]);
    const bare = { ...record, severity: undefined };
    // A stream has no `--full` to rerun with, so the agent line carries `why` and `docs` up front.
    if (detection.reader === "agent") return row(bare, true);
    const text = rowTree(bare, style ?? createStyle(false), true, true);
    // `log` maps to info, which has no workflow command, so it prints the tree alone.
    const annotation = github ? githubAnnotations([record]).trimEnd() : "";
    return annotation ? `${text}\n${annotation}` : text;
  };
}
