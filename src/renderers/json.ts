import type { Chunk, DiagnosticRecord, Renderer, RunState } from "../types.ts";

function document(run: RunState): Record<string, unknown> {
  const { failure } = run;
  if (failure) {
    return {
      schema: failure.schema ?? run.schema,
      status: failure.status,
      error: failure.error,
      ...(failure.missing === undefined ? {} : { missing: failure.missing }),
      ...(failure.rerun === undefined ? {} : { rerun: failure.rerun }),
    };
  }
  const diagnostics: DiagnosticRecord[] = [];
  const next: { command: string; reason?: string }[] = [];
  for (const entry of run.entries) {
    if (entry.type === "diagnostic") diagnostics.push(entry.diagnostic);
    else if (entry.type === "next") next.push({ command: entry.command, reason: entry.reason });
  }
  return {
    schema: run.schema,
    status: run.status,
    summary: run.counts,
    diagnostics,
    result: run.result,
    next,
    ...(run.answer === undefined ? {} : { answer: run.answer }),
  };
}

/** The `json` format: one document on stdout, also on failure; `log` entries are dropped. */
export const jsonRenderer: Renderer = {
  render(run): Chunk {
    return { stdout: `${JSON.stringify(document(run), null, 2)}\n` };
  },
};
