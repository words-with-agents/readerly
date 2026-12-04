import type { DiagnosticRecord, DiagnosticSink, Severity } from "./types.ts";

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
