import { createAnnotations } from "./annotations.ts";
import type { DiagnosticRecord } from "./types.ts";

/**
 * GitHub Actions workflow commands for the errors and warnings, at most `cap`
 * of each kind in input order, one per line. The caller decides whether to print them.
 */
export function githubAnnotations(list: readonly DiagnosticRecord[], cap?: number): string {
  const annotations = createAnnotations(cap);
  for (const record of list) {
    annotations.add(record);
    if (annotations.full) break;
  }
  return annotations.output;
}
