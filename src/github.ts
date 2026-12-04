import type { DiagnosticRecord } from "./types.ts";

const COMMANDS = { error: "error", warn: "warning" } as const;

/**
 * GitHub Actions workflow commands for the errors and warnings, at most `cap`
 * of each kind in input order, one per line. The caller decides whether to print them.
 */
export function githubAnnotations(list: readonly DiagnosticRecord[], cap = 10): string {
  const counts = { error: 0, warning: 0 };
  let output = "";
  for (const record of list) {
    if (record.severity === "info") continue;
    const command = COMMANDS[record.severity];
    if (counts[command] >= cap) continue;
    counts[command]++;
    output += `${annotation(command, record)}\n`;
  }
  return output;
}

function annotation(command: string, record: DiagnosticRecord): string {
  const properties: Array<[string, string | number]> = [];
  if (record.code !== undefined) properties.push(["title", record.code]);
  if (record.file) {
    properties.push(["file", record.file]);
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
  }
  const message = record.docs ? `${record.message}\n${record.docs}` : record.message;
  const head = properties
    .map(([name, value]) => `${name}=${escapeProperty(String(value))}`)
    .join(",");
  return `::${command}${head && ` ${head}`}::${escapeData(message)}`;
}

function escapeData(value: string): string {
  return value.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");
}

function escapeProperty(value: string): string {
  return escapeData(value).replaceAll(":", "%3A").replaceAll(",", "%2C");
}
