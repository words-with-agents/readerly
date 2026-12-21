import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Counts, DiagnosticRecord } from "../../src/types.ts";

export function golden(name: string): string {
  return readFileSync(join(import.meta.dirname, "../golden", name), "utf8");
}

export function countDiagnostics(list: readonly DiagnosticRecord[]): Counts {
  const counts: Counts = { error: 0, warn: 0, info: 0 };
  for (const d of list) counts[d.severity]++;
  return counts;
}
