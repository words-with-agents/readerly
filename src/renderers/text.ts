import { createAnnotations } from "../annotations.ts";
import { tree } from "../tree.ts";
import type {
  Chunk,
  DiagnosticRecord,
  Failure,
  RenderContext,
  Renderer,
  RunState,
  Severity,
  Style,
  StyleFormat,
} from "../types.ts";
import { countsText, failureCode, withFlag } from "../verdict.ts";
import { locationText, missingText, nextLine } from "./wording.ts";

const ORDER: readonly Severity[] = ["error", "warn", "info"];
const COLORS: Record<Severity, StyleFormat> = { error: "red", warn: "yellow", info: "cyan" };

/** Renders a text report, counting `dropped` diagnostics already elided past `ctx.maxRows`. */
export function renderText(run: RunState, ctx: RenderContext, dropped = 0): Chunk {
  if (run.failure) return { stderr: `${failureTree(run.failure, ctx.style)}\n` };
  const rows: Record<Severity, DiagnosticRecord[]> = { error: [], warn: [], info: [] };
  const annotations = ctx.profile.annotations === "github" ? createAnnotations() : undefined;
  const next: string[] = [];
  let total = dropped;
  for (const entry of run.entries) {
    if (entry.type === "diagnostic") {
      total++;
      const group = rows[entry.diagnostic.severity];
      if (group.length < ctx.maxRows) group.push(entry.diagnostic);
      annotations?.add(entry.diagnostic);
    } else if (entry.type === "next") {
      next.push(nextLine(entry.command, entry.reason));
    }
  }
  const sections: string[] = [];
  const verdict = verdictLine(run, ctx.style);
  if (run.part !== "tail") sections.push(verdict);
  if (total) sections.push(rowsBlock(rows, total, run.rerun, ctx));
  // A tail holds only what came after the head, so each part prints all it has.
  if (run.answer) sections.push(run.answer.replace(/\n$/, ""));
  if (next.length > 0) sections.push(next.join("\n"));
  // The head's verdict went out before the prompt; repeat it when what came after changed it.
  if (run.part === "tail" && run.before && verdictLine(run.before, ctx.style) !== verdict) {
    sections.push(verdict);
  }
  const chunk: Chunk = {};
  if (sections.length > 0) {
    chunk.stdout =
      run.part === "tail"
        ? sections.map((section) => `\n${section}\n`).join("")
        : `${sections.join("\n\n")}\n`;
  }
  if (annotations?.output) chunk.stderr = annotations.output;
  return chunk;
}

/** The `text` format. */
export const textRenderer: Renderer = {
  entry(entry, _run, ctx) {
    if (entry.type !== "log" || ctx.profile.verbosity === "quiet") return undefined;
    return { stdout: `${entry.message}\n` };
  },
  render(run, ctx) {
    return renderText(run, ctx);
  },
};

function verdictLine(run: Pick<RunState, "counts" | "status" | "summary">, style: Style): string {
  const { counts, status, summary } = run;
  // The status picks the glyph, so a tool's `end({ status: "ok" })` never shows ✖; the counts stay in the words.
  const [glyph, color]: [string, StyleFormat] =
    status === "failed"
      ? ["✖", "red"]
      : status === "action_required" || counts.error > 0 || counts.warn > 0
        ? ["⚠", "yellow"]
        : ["✔", "green"];
  const text = summary ? `${countsText(counts)} ${summary}` : countsText(counts);
  return `${style(color, glyph)} ${style("bold", text)}`;
}

function rowsBlock(
  rows: Record<Severity, DiagnosticRecord[]>,
  total: number,
  rerun: string,
  ctx: RenderContext,
): string {
  const lines: string[] = [];
  const limit = Math.trunc(ctx.maxRows);
  for (const severity of ORDER) {
    for (const diagnostic of rows[severity]) {
      if (lines.length >= limit) break;
      lines.push(rowTree(diagnostic, ctx.style, ctx.profile.full));
    }
  }
  const hidden = total - lines.length;
  if (hidden > 0)
    lines.push(ctx.style("dim", `… ${hidden} more (rerun: ${withFlag(rerun, "--full")})`));
  return lines.join("\n");
}

/** A record without a severity, for a caller such as a logger that prints the level itself. */
export type Row = Omit<DiagnosticRecord, "severity"> & { severity?: Severity };

/** `severity CODE  location  message`, then its `why`, `fix` and, with `docs`, `see` branches. */
export function rowTree(d: Row, style: Style, docs: boolean, trimEnd = false): string {
  const lead = [d.severity && style(COLORS[d.severity], d.severity.padEnd(5)), d.code]
    .filter(Boolean)
    .join(" ");
  const headline = [...[lead, locationText(d)].filter(Boolean), d.message].join("  ");
  const branches: Array<[string, string]> = [];
  if (d.why) branches.push(["why", d.why]);
  if (d.fix) branches.push(["fix", d.fix]);
  if (d.docs && docs) branches.push(["see", d.docs]);
  const last = branches.at(-1);
  if (trimEnd && last) last[1] = last[1].trimEnd();
  return tree(trimEnd && !last ? headline.trimEnd() : headline, branches, style);
}

function failureTree(failure: Failure, style: Style): string {
  const { error } = failure;
  const branches: Array<[string, string]> = [];
  if (error.why) branches.push(["why", error.why]);
  if (error.fix) branches.push(["fix", error.fix]);
  for (const m of failure.missing ?? []) branches.push(["missing", missingText(m)]);
  if (failure.rerun) branches.push(["rerun", failure.rerun]);
  if (error.docs) branches.push(["see", error.docs]);
  const head = [failureCode(error), error.file, error.message].filter(Boolean).join(" ");
  return tree(`${style("red", "✖")} ${head}`, branches, style);
}
