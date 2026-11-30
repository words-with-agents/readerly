import { githubAnnotations } from "../github.ts";
import { tree } from "../tree.ts";
import type {
  Chunk,
  DiagnosticRecord,
  Failure,
  Missing,
  RenderContext,
  Renderer,
  RunState,
  Severity,
  Style,
  StyleFormat,
} from "../types.ts";
import { countsText, failureCode, withFlag } from "../verdict.ts";

const ORDER: readonly Severity[] = ["error", "warn", "info"];
const COLORS: Record<Severity, StyleFormat> = { error: "red", warn: "yellow", info: "cyan" };

/** The `text` format. */
export const textRenderer: Renderer = {
  entry(entry, _run, ctx) {
    if (entry.type !== "log" || ctx.profile.verbosity === "quiet") return undefined;
    return { stdout: `${entry.message}\n` };
  },
  render(run, ctx) {
    if (run.failure) return { stderr: `${failureTree(run.failure, ctx.style)}\n` };
    const diagnostics = run.entries.flatMap((entry) =>
      entry.type === "diagnostic" ? [entry.diagnostic] : [],
    );
    const sections: string[] = [];
    const verdict = verdictLine(run, ctx.style);
    if (run.part !== "tail") sections.push(verdict);
    const rows = rowsBlock(diagnostics, run.rerun, ctx);
    if (rows) sections.push(rows);
    // A tail holds only what came after the head, so each part prints all it has.
    if (run.answer) sections.push(run.answer.replace(/\n$/, ""));
    const next = run.entries.flatMap((entry) =>
      entry.type === "next" ? [nextLine(entry.command, entry.reason)] : [],
    );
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
    if (ctx.profile.annotations === "github") {
      const annotations = githubAnnotations(diagnostics);
      if (annotations) chunk.stderr = annotations;
    }
    return chunk;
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
  diagnostics: readonly DiagnosticRecord[],
  rerun: string,
  ctx: RenderContext,
): string | undefined {
  const sorted = ORDER.flatMap((severity) => diagnostics.filter((d) => d.severity === severity));
  if (sorted.length === 0) return undefined;
  const shown = sorted.slice(0, Math.max(0, ctx.maxRows));
  const lines = shown.map((d) => row(d, ctx));
  const hidden = sorted.length - shown.length;
  if (hidden > 0)
    lines.push(ctx.style("dim", `… ${hidden} more (rerun: ${withFlag(rerun, "--full")})`));
  return lines.join("\n");
}

function row(d: DiagnosticRecord, ctx: RenderContext): string {
  const { style } = ctx;
  const parts = [style(COLORS[d.severity], d.severity.padEnd(5))];
  if (d.code) parts.push(` ${d.code}`);
  const location = locationText(d);
  if (location) parts.push(`  ${location}`);
  parts.push(`  ${d.message}`);
  const branches: Array<[string, string]> = [];
  if (d.why) branches.push(["why", d.why]);
  if (d.fix) branches.push(["fix", d.fix]);
  if (d.docs && ctx.profile.full) branches.push(["see", d.docs]);
  return tree(parts.join(""), branches, style);
}

function locationText(d: DiagnosticRecord): string | undefined {
  if (!d.file) return undefined;
  if (d.line === undefined) return d.file;
  return d.column === undefined ? `${d.file}:${d.line}` : `${d.file}:${d.line}:${d.column}`;
}

function nextLine(command: string, reason: string | undefined): string {
  return reason ? `next: ${command}   (${reason})` : `next: ${command}`;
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

function missingText(m: Missing): string {
  let text = m.flag ?? m.field;
  if (m.env) text += ` (${m.env})`;
  if (m.choices && m.choices.length > 0) text += `, one of ${m.choices.join(", ")}`;
  return text;
}
