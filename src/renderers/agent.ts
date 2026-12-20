// The `agent` format: compact text under a character budget, verdict on line 1, footer last.
import { planGroups, type BudgetGroup } from "../budget.ts";
import type { Chunk, Failure, Profile, Renderer, RunState, Severity } from "../types.ts";
import { countsText, failureCode, verdictWord, withFlag } from "../verdict.ts";
import type { Row } from "./text.ts";
import { locationText, missingText, nextLine } from "./wording.ts";

type Kind = "next" | Severity | "log" | "answer";

/** Planning order: next lines first, then errors, warnings, infos, and logs last. */
const tiers: Record<Kind, number> = { next: 0, error: 1, warn: 2, info: 3, log: 4, answer: 1 };
/** Printing order, and the footer's: rows, then logs, then next lines. */
const printOrder: readonly Kind[] = ["error", "warn", "info", "log", "answer", "next"];

interface Line {
  kind: Kind;
  group: string;
  text: string;
}

function oneLine(text: string): string {
  return text.replace(/\s*[\r\n\u2028\u2029]\s*/g, " ");
}

/** Joins sentences with `. `, without doubling the stop a sentence already has. */
function sentences(parts: readonly string[]): string {
  return parts.reduce((joined, part) =>
    /[.!?]$/.test(joined) ? `${joined} ${part}` : `${joined}. ${part}`,
  );
}

function stop(text: string): string {
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

/** One line: `severity CODE location message. fix: …`, with `why` and `docs` when `full`. */
export function row(d: Row, full: boolean): string {
  const head = [d.severity, d.code, locationText(d), oneLine(d.message)].filter(Boolean).join(" ");
  const tail = [
    full && d.why !== undefined ? `why: ${oneLine(d.why)}` : undefined,
    d.fix === undefined ? undefined : `fix: ${oneLine(d.fix)}`,
    full && d.docs !== undefined ? `docs: ${oneLine(d.docs).trim()}` : undefined,
  ].filter((part) => part !== undefined);
  return sentences([head, ...tail]);
}

function label(kind: Kind, n: number): string {
  if (kind === "answer") return `${n} ${n === 1 ? "line" : "lines"}`;
  return `${n} ${kind}`;
}

function footer(hidden: ReadonlyMap<Kind, number>, rerun: string): string {
  const parts = printOrder.flatMap((kind) => {
    const n = hidden.get(kind) ?? 0;
    return n > 0 ? [label(kind, n)] : [];
  });
  return `hidden: ${parts.join(", ")}. rerun: ${withFlag(rerun, "--full")}, or ${withFlag(rerun, "--format json")}`;
}

function title(run: RunState): string {
  return run.command === undefined ? run.tool : `${run.tool} ${run.command}`;
}

function verdict(run: RunState): string {
  const summary = run.summary === undefined || run.summary === "" ? "" : ` ${run.summary}`;
  return stop(`${title(run)}: ${verdictWord(run.status)}. ${countsText(run.counts)}${summary}`);
}

function bodyLines(run: RunState, full: boolean): Line[] {
  const lines: Line[] = [];
  if (run.answer !== undefined) {
    const text = run.answer.endsWith("\n") ? run.answer.slice(0, -1) : run.answer;
    for (const line of text.split("\n"))
      lines.push({ kind: "answer", group: "answer", text: line });
  }
  for (const entry of run.entries) {
    if (entry.type === "next") {
      lines.push({ kind: "next", group: "next", text: nextLine(entry.command, entry.reason) });
    } else if (run.answer !== undefined) {
      continue;
    } else if (entry.type === "log") {
      lines.push({ kind: "log", group: "log", text: oneLine(entry.message) });
    } else {
      const d = entry.diagnostic;
      lines.push({ kind: d.severity, group: `${d.severity}\0${d.code ?? ""}`, text: row(d, full) });
    }
  }
  return lines;
}

/** Picks the lines that fit `budget` after `fixed`, whole, in planning priority. */
function plan(lines: readonly Line[], fixed: number, budget: number): boolean[] {
  const byGroup = new Map<string, BudgetGroup & { members: number[] }>();
  for (const [index, line] of lines.entries()) {
    let group = byGroup.get(line.group);
    if (!group) {
      group = { tier: tiers[line.kind], header: 0, rows: [], detail: 0, members: [] };
      byGroup.set(line.group, group);
    }
    group.rows.push(line.text.length + 1);
    group.members.push(index);
  }
  const keep = lines.map(() => false);
  for (const { group, shown } of planGroups(fixed, [...byGroup.values()], budget)) {
    if (!shown.header) continue;
    for (const index of group.members.slice(0, shown.rows)) keep[index] = true;
  }
  return keep;
}

function hiddenOf(lines: readonly Line[], keep: readonly boolean[]): Map<Kind, number> {
  const hidden = new Map<Kind, number>();
  for (const [index, line] of lines.entries()) {
    if (!keep[index]) hidden.set(line.kind, (hidden.get(line.kind) ?? 0) + 1);
  }
  return hidden;
}

function report(run: RunState, profile: Profile): string {
  const head = run.part === "tail" ? [] : [verdict(run)];
  const fixed = head.reduce((sum, line) => sum + line.length + 1, 0);
  const lines = bodyLines(run, profile.full);
  // Every row costs its text and a newline. Only a truncated report needs a plan and a footer.
  const size = lines.reduce((sum, line) => sum + line.text.length + 1, fixed);
  const keep =
    size <= profile.budget
      ? undefined
      : plan(lines, fixed + footer(hiddenOf(lines, []), run.rerun).length + 1, profile.budget);
  const body = printOrder.flatMap((kind) =>
    lines
      .filter((line, index) => line.kind === kind && (!keep || keep[index]))
      .map((line) => line.text),
  );
  const out = [...head, ...body];
  if (keep && lines.length > 0) out.push(footer(hiddenOf(lines, keep), run.rerun));
  return out.length > 0 ? `${out.join("\n")}\n` : "";
}

/**
 * The verdict, then why, fix, missing, rerun and docs. Over the budget, docs, why and then fix go
 * first; the verdict, the missing inputs and the rerun always stay, since the agent needs them to act.
 */
function failureReport(run: RunState, failure: Failure, profile: Profile): string {
  const { error } = failure;
  const { full, budget } = profile;
  const head = [failureCode(error), error.file, stop(oneLine(error.message))]
    .filter(Boolean)
    .join(" ");
  const verdictText = `${title(run)}: ${verdictWord(failure.status)}. ${oneLine(head)}`;
  const optional = {
    why: full && error.why !== undefined ? `why: ${oneLine(error.why)}` : undefined,
    fix: error.fix === undefined ? undefined : `fix: ${oneLine(error.fix)}`,
    docs: full && error.docs !== undefined ? `docs: ${error.docs}` : undefined,
  };
  const build = (hidden: readonly string[]): string[] => {
    const lines = [verdictText];
    if (optional.why !== undefined && !hidden.includes("why")) lines.push(optional.why);
    if (optional.fix !== undefined && !hidden.includes("fix")) lines.push(optional.fix);
    for (const m of failure.missing ?? []) lines.push(`missing: ${missingText(m)}`);
    if (failure.rerun !== undefined) lines.push(`rerun: ${failure.rerun}`);
    if (optional.docs !== undefined && !hidden.includes("docs")) lines.push(optional.docs);
    if (hidden.length > 0)
      lines.push(`hidden: ${hidden.join(", ")}. rerun: ${withFlag(run.rerun, "--full")}`);
    return lines;
  };
  const size = (lines: readonly string[]): number =>
    lines.reduce((sum, line) => sum + line.length + 1, 0);
  const hidden: string[] = [];
  let lines = build(hidden);
  for (const kind of ["docs", "why", "fix"] as const) {
    if (size(lines) <= budget) break;
    if (optional[kind] === undefined) continue;
    hidden.push(kind);
    lines = build(hidden);
  }
  return `${lines.join("\n")}\n`;
}

/** The `agent` format. */
export const agentRenderer: Renderer = {
  render(run, ctx): Chunk {
    if (run.failure !== undefined) {
      return { stdout: failureReport(run, run.failure, ctx.profile) };
    }
    const stdout = report(run, ctx.profile);
    return stdout === "" ? {} : { stdout };
  },
};
