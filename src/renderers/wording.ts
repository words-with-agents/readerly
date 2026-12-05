// Words the text and agent renderers share, so a next step or a location reads the same in both.
import type { DiagnosticRecord, Missing } from "../types.ts";

/** `file:line:column`, as much of it as the diagnostic has; undefined without a file. */
export function locationText(
  d: Pick<DiagnosticRecord, "file" | "line" | "column">,
): string | undefined {
  if (!d.file) return undefined;
  if (d.line === undefined) return d.file;
  return d.column === undefined ? `${d.file}:${d.line}` : `${d.file}:${d.line}:${d.column}`;
}

export function nextLine(command: string, reason?: string): string {
  return reason ? `next: ${command}   (${reason})` : `next: ${command}`;
}

/** A missing input: its flag or field, then its env variable and choices when it has them. */
export function missingText(m: Missing): string {
  let text = m.flag ?? m.field;
  if (m.env) text += ` (${m.env})`;
  if (m.choices && m.choices.length > 0) text += `, one of ${m.choices.join(", ")}`;
  return text;
}
