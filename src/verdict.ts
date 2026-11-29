// Shared wording for the verdict line, so text, agent and jsonl say the same thing.
import type { Counts, DiagnosticRecord, Status } from "./types.ts";

const nouns = {
  error: ["error", "errors"],
  warn: ["warning", "warnings"],
  info: ["info", "infos"],
} as const;

/** `2 errors, 1 warning`; zero kinds are left out, and no diagnostics at all is `no problems`. */
export function countsText(counts: Counts): string {
  const parts: string[] = [];
  for (const kind of ["error", "warn", "info"] as const) {
    const n = counts[kind];
    if (n > 0) parts.push(`${n} ${nouns[kind][n === 1 ? 0 : 1]}`);
  }
  return parts.length > 0 ? parts.join(", ") : "no problems";
}

/** The word after `acme check:` on the agent verdict line. */
export function verdictWord(status: Status): string {
  return status === "ok" ? "ok" : status === "failed" ? "failed" : "action required";
}

export function countDiagnostics(list: readonly DiagnosticRecord[]): Counts {
  const counts: Counts = { error: 0, warn: 0, info: 0 };
  for (const d of list) counts[d.severity]++;
  return counts;
}
