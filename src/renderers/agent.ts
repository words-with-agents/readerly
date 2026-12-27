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

const LINE_BREAK = /\s*[\r\n\u2028\u2029]\s*/g;

function oneLine(text: string): string {
  if (
    !text.includes("\n") &&
    !text.includes("\r") &&
    !text.includes("\u2028") &&
    !text.includes("\u2029")
  ) {
    return text;
  }
  return text.replace(LINE_BREAK, " ");
}

function hasStop(text: string): boolean {
  const last = text.charCodeAt(text.length - 1);
  return last === 46 || last === 33 || last === 63;
}

/** Joins sentences with `. `, without doubling the stop a sentence already has. */
function appendSentence(joined: string, part: string): string {
  return hasStop(joined) ? `${joined} ${part}` : `${joined}. ${part}`;
}

function stop(text: string): string {
  return hasStop(text) ? text : `${text}.`;
}

/** One line: `severity CODE location message. fix: …`, with `why` and `docs` when `full`. */
export function row(d: Row, full: boolean): string {
  let text = d.severity ?? "";
  if (d.code) text = text ? `${text} ${d.code}` : d.code;
  const location = locationText(d);
  if (location) text = text ? `${text} ${location}` : location;
  const message = oneLine(d.message);
  if (message) text = text ? `${text} ${message}` : message;
  if (full && d.why !== undefined) text = appendSentence(text, `why: ${oneLine(d.why)}`);
  if (d.fix !== undefined) text = appendSentence(text, `fix: ${oneLine(d.fix)}`);
  if (full && d.docs !== undefined) text = appendSentence(text, `docs: ${oneLine(d.docs).trim()}`);
  return text;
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

interface CollectedBody {
  lines: Line[];
  totals: Map<Kind, number>;
  formattedChars: number;
  overflowed: boolean;
}

function collectBody(run: RunState, full: boolean, remaining: number): CollectedBody {
  const lines: Line[] = [];
  const totals = new Map<Kind, number>();
  const groupChars = new Map<string, number>();
  const tierChars = [0, 0, 0, 0, 0];
  let tierFloor = remaining <= 0 ? -1 : Number.POSITIVE_INFINITY;
  let formattedChars = 0;
  let overflowed = false;

  const count = (kind: Kind) => {
    totals.set(kind, (totals.get(kind) ?? 0) + 1);
  };

  const canKeep = (kind: Kind, group: string): boolean => {
    const tier = tiers[kind];
    if (tier > tierFloor) {
      overflowed = true;
      return false;
    }
    if ((groupChars.get(group) ?? 0) >= remaining) {
      overflowed = true;
      return false;
    }
    return true;
  };

  const record = (kind: Kind, group: string, text: string) => {
    const cost = text.length + 1;
    lines.push({ kind, group, text });
    formattedChars += cost;
    groupChars.set(group, (groupChars.get(group) ?? 0) + cost);
    const tier = tiers[kind];
    tierChars[tier]! += cost;
    if (tier < tierFloor) {
      let sum = 0;
      for (let t = 0; t <= tier; t++) sum += tierChars[t]!;
      if (sum > remaining) tierFloor = tier;
    }
  };

  if (run.answer !== undefined) {
    const text = run.answer.endsWith("\n") ? run.answer.slice(0, -1) : run.answer;
    let pos = 0;
    for (;;) {
      const nl = text.indexOf("\n", pos);
      count("answer");
      if (canKeep("answer", "answer")) {
        record("answer", "answer", nl === -1 ? text.slice(pos) : text.slice(pos, nl));
      } else if (nl !== -1) {
        // Count the rest of the answer lines without slicing strings that cannot fit the budget.
        let extra = 0;
        for (let cursor = nl + 1; ;) {
          extra++;
          const next = text.indexOf("\n", cursor);
          if (next === -1) break;
          cursor = next + 1;
        }
        totals.set("answer", (totals.get("answer") ?? 0) + extra);
        break;
      }
      if (nl === -1) break;
      pos = nl + 1;
    }
  }

  for (const entry of run.entries) {
    if (entry.type === "next") {
      count("next");
      if (canKeep("next", "next")) record("next", "next", nextLine(entry.command, entry.reason));
    } else if (run.answer !== undefined) {
      continue;
    } else if (entry.type === "log") {
      count("log");
      if (canKeep("log", "log")) record("log", "log", oneLine(entry.message));
    } else {
      const d = entry.diagnostic;
      const kind = d.severity;
      count(kind);
      if (tiers[kind] > tierFloor) {
        overflowed = true;
        continue;
      }
      const group = `${kind}\0${d.code ?? ""}`;
      if (canKeep(kind, group)) record(kind, group, row(d, full));
    }
  }

  return { lines, totals, formattedChars, overflowed };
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

function report(run: RunState, profile: Profile): string {
  const head = run.part === "tail" ? [] : [verdict(run)];
  const fixed = head.reduce((sum, line) => sum + line.length + 1, 0);
  const { lines, totals, formattedChars, overflowed } = collectBody(
    run,
    profile.full,
    profile.budget - fixed,
  );
  // Every row costs its text and a newline. Only a truncated report needs a plan and a footer.
  const truncated = overflowed || fixed + formattedChars > profile.budget;
  const keep = truncated
    ? plan(lines, fixed + footer(totals, run.rerun).length + 1, profile.budget)
    : undefined;
  const byKind: Record<Kind, string[]> = {
    error: [],
    warn: [],
    info: [],
    log: [],
    answer: [],
    next: [],
  };
  for (let index = 0; index < lines.length; index++) {
    if (keep && !keep[index]) continue;
    const line = lines[index]!;
    byKind[line.kind].push(line.text);
  }
  const out = [...head];
  for (const kind of printOrder) {
    for (const text of byKind[kind]) out.push(text);
  }
  if (truncated && totals.size > 0) {
    const hidden = new Map<Kind, number>();
    for (const [kind, total] of totals) {
      const missing = total - byKind[kind].length;
      if (missing > 0) hidden.set(kind, missing);
    }
    if (hidden.size > 0) out.push(footer(hidden, run.rerun));
  }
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
