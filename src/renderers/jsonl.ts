import { countsText } from "../verdict.ts";
import type { Chunk, Entry, Renderer, RunState } from "../types.ts";

const line = (record: Record<string, unknown>): string => `${JSON.stringify(record)}\n`;

function version(run: RunState): string {
  const tool = run.version === undefined ? run.tool : `${run.tool}@${run.version}`;
  return line({ type: "version", schema: run.schema, tool });
}

function record(entry: Entry): string {
  if (entry.type === "diagnostic") {
    // `type` is the record's kind; a diagnostic's own `type` field must not replace it.
    const { type: _, ...diagnostic } = entry.diagnostic as typeof entry.diagnostic & {
      type?: unknown;
    };
    return line({ type: "diagnostic", ...diagnostic });
  }
  if (entry.type === "log") return line({ type: "log", message: entry.message });
  return line({ type: "next", message: entry.command, reason: entry.reason });
}

/** The `jsonl` format: a `version` record, each entry as it arrives, then the `result` record. */
export const jsonlRenderer: Renderer = {
  entry(entry, run): Chunk {
    const first = run.part !== "tail" && run.entries[0] === entry;
    return { stdout: `${first ? version(run) : ""}${record(entry)}` };
  },
  render(run): Chunk {
    let out = run.part !== "tail" && run.entries.length === 0 ? version(run) : "";
    const { failure } = run;
    if (failure) {
      out += line({
        type: "error",
        ...failure.error,
        ...(failure.missing === undefined ? {} : { missing: failure.missing }),
        ...(failure.rerun === undefined ? {} : { rerun: failure.rerun }),
      });
    }
    if (run.answer !== undefined) out += line({ type: "answer", message: run.answer });
    const message = failure
      ? failure.error.message
      : `${countsText(run.counts)}${run.summary ? ` ${run.summary}` : ""}`;
    out += line({
      type: "result",
      status: failure?.status ?? run.status,
      message,
      data: run.result,
    });
    return { stdout: out };
  },
};
