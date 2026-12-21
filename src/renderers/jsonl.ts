import { countsText } from "../verdict.ts";
import type { Chunk, Entry, Renderer, RunState } from "../types.ts";

const line = (record: Record<string, unknown>): string => `${JSON.stringify(record)}\n`;

/** A record of kind `type`, first; a field of the same name in `fields` must not replace it. */
function tagged(type: string, fields: object): string {
  return line(Object.assign({ type }, fields, { type }));
}

/**
 * The `result` record with the result as `data`. On a failure a result that can't be serialized
 * becomes `{}`, so the error still goes out; it is serialized once, since a `toJSON` may not repeat.
 */
function resultRecord(run: RunState, fields: Record<string, unknown>): string {
  if (!run.failure) return line({ ...fields, data: run.result });
  try {
    return line({ ...fields, data: run.result });
  } catch {
    return line({ ...fields, data: {} });
  }
}

function version(run: Pick<RunState, "tool" | "version" | "schema">): string {
  const tool = run.version === undefined ? run.tool : `${run.tool}@${run.version}`;
  return line({ type: "version", schema: run.schema, tool });
}

function record(entry: Entry): string {
  if (entry.type === "diagnostic") return tagged("diagnostic", entry.diagnostic);
  if (entry.type === "log") return line({ type: "log", message: entry.message });
  return line({ type: "next", message: entry.command, reason: entry.reason });
}

/** Formats one JSONL entry, prepending `version` when `withVersion` is true. */
export function formatJsonlEntry(
  entry: Entry,
  meta: Pick<RunState, "tool" | "version" | "schema">,
  withVersion: boolean,
): Chunk {
  return { stdout: `${withVersion ? version(meta) : ""}${record(entry)}` };
}

/** Formats the closing JSONL records, prepending `version` when `withVersion` is true. */
export function renderJsonl(run: RunState, withVersion: boolean): Chunk {
  let out = withVersion ? version(run) : "";
  const { failure } = run;
  if (failure) {
    out += tagged("error", {
      ...failure.error,
      ...(failure.missing === undefined ? {} : { missing: failure.missing }),
      ...(failure.rerun === undefined ? {} : { rerun: failure.rerun }),
    });
  }
  if (run.answer !== undefined) out += line({ type: "answer", message: run.answer });
  const message = failure
    ? failure.error.message
    : `${countsText(run.counts)}${run.summary ? ` ${run.summary}` : ""}`;
  out += resultRecord(run, { type: "result", status: failure?.status ?? run.status, message });
  return { stdout: out };
}

/** The `jsonl` format: a `version` record, each entry as it arrives, then the `result` record. */
export const jsonlRenderer: Renderer = {
  entry(entry, run): Chunk {
    return formatJsonlEntry(entry, run, run.part !== "tail" && run.entries[0] === entry);
  },
  render(run): Chunk {
    return renderJsonl(run, run.part !== "tail" && run.entries.length === 0);
  },
};
