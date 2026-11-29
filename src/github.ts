import type { DiagnosticRecord } from "./types.ts";

const COMMANDS = { error: "error", warn: "warning" } as const;

/**
 * GitHub Actions workflow commands for the errors and warnings that have a `file`, at most `cap`
 * of each kind in input order, one per line. The caller decides whether to print them.
 */
export function githubAnnotations(list: readonly DiagnosticRecord[], cap = 10): string {
  const counts = { error: 0, warning: 0 };
  let output = "";
  for (const record of list) {
    if (record.severity === "info" || !record.file) continue;
    const command = COMMANDS[record.severity];
    if (counts[command] >= cap) continue;
    counts[command]++;
    output += `${annotation(command, record, record.file)}\n`;
  }
  return output;
}

function annotation(command: string, record: DiagnosticRecord, file: string): string {
  const properties: Array<[string, string | number]> = [];
  if (record.code !== undefined) properties.push(["title", record.code]);
  properties.push(["file", file]);
  const { line, column, endLine, endColumn } = record;
  if (line !== undefined) {
    properties.push(["line", line]);
    const sameLine = endLine === undefined || endLine === line;
    if (sameLine && column !== undefined) properties.push(["col", column]);
    if (endLine !== undefined) {
      properties.push(["endLine", endLine]);
      if (endLine === line && endColumn !== undefined) properties.push(["endColumn", endColumn]);
    }
  }
  const message = record.docs ? `${record.message}\n${record.docs}` : record.message;
  return `::${command} ${properties
    .map(([name, value]) => `${name}=${escapeProperty(String(value))}`)
    .join(",")}::${escapeData(message)}`;
}

function escapeData(value: string): string {
  return value.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");
}

function escapeProperty(value: string): string {
  return escapeData(value).replaceAll(":", "%3A").replaceAll(",", "%2C");
}
