// Shared wording for the verdict line, so text, agent and jsonl say the same thing.
import type { Counts, Failure, Status } from "./types.ts";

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

/**
 * The counts, then the summary. A run can fail with no diagnostics, and `failed. no problems`
 * would contradict itself, so the counts are left out there.
 */
export function outcomeText(counts: Counts, status: Status, summary: string | undefined): string {
  const unexplained = status === "failed" && !counts.error && !counts.warn && !counts.info;
  return [unexplained ? "" : countsText(counts), summary].filter(Boolean).join(" ");
}

/** The word after `acme check:` on the agent verdict line. */
export function verdictWord(status: Status): string {
  return status === "ok" ? "ok" : status === "failed" ? "failed" : "action required";
}

export function failureCode({ code, message }: Failure["error"]): string | undefined {
  return code && !message.startsWith(`${code}:`) ? code : undefined;
}

/** `rerun` with `flags` added before a `--`, so a parser still reads them as options. */
export function withFlag(rerun: string, flags: string): string {
  // Tokens as `createOut` quotes them: bare shell-safe words or single-quoted strings.
  const tokens: readonly string[] = rerun.match(/(?:'[^']*'|\\'|[^\s'\\])+/g) ?? [];
  const end = tokens.indexOf("--");
  if (end === -1) return `${rerun} ${flags}`;
  return [...tokens.slice(0, end), flags, ...tokens.slice(end)].join(" ");
}
