// The design's `check` example (docs/design/design.md, "One command, five readers"), run by test/golden.test.ts
// and, in the browser, by the docs site's demo and playground.
import { createOut } from "../../src/out.ts";
import type { DiagnosticRecord, Io } from "../../src/types.ts";

export type Finding = DiagnosticRecord & { fixable: boolean };

export const findings: Finding[] = [
  {
    severity: "error",
    code: "ACME001",
    message: "Route handler reads process.env at module scope",
    why: "The value is fixed at build time",
    fix: "Read it inside the handler",
    file: "src/app.ts",
    line: 14,
    column: 3,
    fixable: true,
  },
  {
    severity: "error",
    code: "ACME004",
    message: "Top-level await in a server entry",
    fix: "Move the call into the plugin setup",
    file: "src/db.ts",
    line: 3,
    column: 1,
    fixable: true,
  },
  {
    severity: "warn",
    code: "ACME010",
    message: "Alias shadows a workspace package",
    file: "vite.config.ts",
    line: 8,
    column: 5,
    fixable: false,
  },
];

export function check(argv: string[], io: Io): Promise<number> {
  return checkWith(findings, argv, io);
}

/** `acme check` over any findings, for the docs playground. */
export async function checkWith(
  found: readonly Finding[],
  argv: string[],
  io: Io,
): Promise<number> {
  const out = createOut<{ files: number; durationMs: number }>({
    tool: "acme",
    command: "check",
    version: "1.2.0",
    argv,
    io,
    summary: (result) =>
      result.files === undefined
        ? undefined
        : `in ${result.files} files (${((result.durationMs ?? 0) / 1000).toFixed(1)}s)`,
  });
  const scan = out.progress("Scanning files");
  scan.update({ done: 212, total: 212 });
  scan.stop();

  for (const { fixable: _, ...f } of found) out.diagnostic(f);
  out.set({ files: 212, durationMs: 840 });

  const fixable = found.filter((f) => f.fixable).length;
  const fix =
    fixable > 0 &&
    (await out.confirm({
      name: "fix",
      flag: "--fix",
      default: false,
      message: `Apply ${fixable} safe fixes?`,
      reason: `applies ${fixable} safe fixes`,
    }));
  if (fix) out.log(`Applied ${fixable} fixes.`);
  out.next("acme explain <code>", "explains one code");
  return out.end();
}
