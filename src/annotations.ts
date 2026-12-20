import type { DiagnosticRecord } from "./types.ts";

interface Annotations {
  output: string;
  full: boolean;
  add(record: DiagnosticRecord): void;
}

/** Build workflow commands in input order without buffering the diagnostics. */
export function createAnnotations(cap = 10): Annotations {
  let errors = 0;
  let warnings = 0;
  return {
    output: "",
    full: false,
    add(record) {
      if (this.full || record.severity === "info") return;
      if (record.severity === "error") {
        if (errors >= cap) return;
        errors++;
      } else {
        if (warnings >= cap) return;
        warnings++;
      }
      const command = record.severity === "error" ? "error" : "warning";
      this.output += `${annotation(command, record)}\n`;
      this.full = errors >= cap && warnings >= cap;
    },
  };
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
