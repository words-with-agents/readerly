import { readFileSync } from "node:fs";
import { stripVTControlCharacters } from "node:util";
import { expect, test } from "vite-plus/test";
import { createStyle } from "../src/color.ts";
import { failure } from "../src/envelope.ts";
import { resolveProfile } from "../src/profile.ts";
import { textRenderer } from "../src/renderers/text.ts";
import type {
  Chunk,
  Counts,
  Detection,
  DiagnosticRecord,
  Entry,
  RenderContext,
  RunState,
} from "../src/types.ts";
import { findings } from "./golden/check.ts";

function countDiagnostics(list: readonly DiagnosticRecord[]): Counts {
  const counts: Counts = { error: 0, warn: 0, info: 0 };
  for (const d of list) counts[d.severity]++;
  return counts;
}

const golden = (name: string): string =>
  readFileSync(new URL(`golden/${name}`, import.meta.url), "utf8");

const records: DiagnosticRecord[] = findings.map((finding) => {
  const record: DiagnosticRecord & { fixable?: boolean } = { ...finding };
  delete record.fixable;
  return record;
});
const diagnosticEntries: Entry[] = records.map((diagnostic) => ({
  type: "diagnostic",
  diagnostic,
}));
const explain: Entry = {
  type: "next",
  command: "acme explain <code>",
  reason: "explains one code",
};

const terminal: Detection = {
  reader: "terminal",
  reason: "stdout is a TTY",
  stdout: { isTTY: true, columns: 100 },
  stderr: { isTTY: true },
  stdin: { isTTY: true },
};

const actions: Detection = {
  reader: "ci",
  reason: "GITHUB_ACTIONS",
  ci: { name: "github-actions" },
  stdout: { isTTY: false },
  stderr: { isTTY: false },
  stdin: { isTTY: false },
};

function context(
  detection: Detection,
  options: { argv?: string[]; color?: boolean; maxRows?: number } = {},
): RenderContext {
  const profile = resolveProfile({ tool: "acme", argv: options.argv ?? [], detection, env: {} });
  return {
    profile,
    style: createStyle(options.color ?? false),
    maxRows: options.maxRows ?? Infinity,
  };
}

function run(entries: readonly Entry[], overrides: Partial<RunState> = {}): RunState {
  const counts = countDiagnostics(
    entries.flatMap((e) => (e.type === "diagnostic" ? [e.diagnostic] : [])),
  );
  return {
    tool: "acme",
    command: "check",
    version: "1.2.0",
    schema: "acme.check/v1",
    rerun: "acme check",
    entries,
    counts,
    result: { files: 212, durationMs: 840 },
    status: counts.error > 0 ? "failed" : "ok",
    summary: "in 212 files (0.8s)",
    part: "whole",
    ...overrides,
  };
}

function headThenTail(ctx: RenderContext): [Chunk, Chunk] {
  const counts = countDiagnostics(records);
  const head = textRenderer.render(
    run(diagnosticEntries, { part: "head", status: "failed", counts }),
    ctx,
  );
  const tail = textRenderer.render(run([explain], { part: "tail", status: "failed", counts }), ctx);
  return [head, tail];
}

test("the terminal golden, as a head before the prompt and a tail after it", () => {
  const [head, tail] = headThenTail(context(terminal));
  expect((head.stdout ?? "") + (tail.stdout ?? "")).toBe(golden("terminal.stdout.txt"));
  expect(head.stderr).toBeUndefined();
  expect(tail.stderr).toBeUndefined();
});

test("the head holds the verdict and rows; the tail only what came after", () => {
  const [head, tail] = headThenTail(context(terminal));
  expect(head.stdout).toMatch(/^✖ 2 errors, 1 warning/);
  expect(head.stdout).not.toContain("next:");
  expect(tail.stdout).toBe("\nnext: acme explain <code>   (explains one code)\n");
});

test("a tail with a new row and an answer", () => {
  const late: Entry = {
    type: "diagnostic",
    diagnostic: { severity: "info", code: "ACME020", message: "Cache was cold" },
  };
  const counts = countDiagnostics([...records, late.diagnostic]);
  const tail = textRenderer.render(
    run([late, explain], { part: "tail", counts, answer: "Done.\n" }),
    context(terminal),
  );
  expect(tail.stdout).toBe(
    "\ninfo  ACME020  Cache was cold\n\nDone.\n\nnext: acme explain <code>   (explains one code)\n",
  );
});

test("the actions golden, rendered whole with GitHub annotations", () => {
  const ctx = context(actions);
  expect(ctx.profile.annotations).toBe("github");
  const chunk = textRenderer.render(
    run([
      ...diagnosticEntries,
      { type: "next", command: "acme check --fix", reason: "applies 2 safe fixes" },
      explain,
    ]),
    ctx,
  );
  expect(chunk.stdout).toBe(golden("actions.stdout.txt"));
  expect(chunk.stderr).toBe(golden("actions.stderr.txt"));
});

test("the row cap keeps GitHub annotations in input order, including hidden rows", () => {
  const entries = [
    { type: "diagnostic", diagnostic: { severity: "warn", message: "first" } },
    explain,
    { type: "diagnostic", diagnostic: { severity: "error", message: "second" } },
    { type: "diagnostic", diagnostic: { severity: "error", message: "third" } },
  ] satisfies Entry[];
  const chunk = textRenderer.render(run(entries), context(actions, { maxRows: 1 }));
  expect(chunk.stdout).toContain("error  second");
  expect(chunk.stdout).toContain("… 2 more");
  expect(chunk.stdout).toContain("next: acme explain");
  expect(chunk.stderr).toBe("::warning::first\n::error::second\n::error::third\n");
});

test("verdict glyphs: ok, warnings only, failed", () => {
  const ctx = context(terminal);
  expect(textRenderer.render(run([], { summary: undefined }), ctx).stdout).toBe("✔ no problems\n");
  const warn = diagnosticEntries.filter(
    (e) => e.type === "diagnostic" && e.diagnostic.severity === "warn",
  );
  expect(textRenderer.render(run(warn), ctx).stdout).toMatch(
    /^⚠ 1 warning in 212 files \(0\.8s\)\n/,
  );
  expect(textRenderer.render(run(diagnosticEntries), ctx).stdout).toMatch(/^✖ /);
});

test("the row cap cuts whole rows, keeps errors first and names the rerun", () => {
  const warnings: Entry[] = Array.from({ length: 4 }, (_, i) => ({
    type: "diagnostic",
    diagnostic: { severity: "warn", code: `W${i}`, message: `warning ${i}` },
  }));
  const errors: Entry[] = Array.from({ length: 2 }, (_, i) => ({
    type: "diagnostic",
    diagnostic: { severity: "error", code: `E${i}`, message: `error ${i}`, fix: `fix ${i}` },
  }));
  const chunk = textRenderer.render(
    run([...warnings, ...errors], { summary: undefined }),
    context(terminal, { maxRows: 3 }),
  );
  expect(chunk.stdout).toBe(
    [
      "✖ 2 errors, 4 warnings",
      "",
      "error E0  error 0",
      "╰▶ fix: fix 0",
      "error E1  error 1",
      "╰▶ fix: fix 1",
      "warn  W0  warning 0",
      "… 3 more (rerun: acme check --full)",
      "",
    ].join("\n"),
  );
});

test("--full lifts the cap and adds docs as a see branch", () => {
  const entries: Entry[] = [
    {
      type: "diagnostic",
      diagnostic: {
        severity: "warn",
        code: "ACME010",
        message: "Alias shadows a workspace package",
        docs: "https://acme.dev/ACME010",
      },
    },
    ...diagnosticEntries,
  ];
  const capped = textRenderer.render(run(entries), context(terminal, { maxRows: 1 })).stdout;
  expect(capped).not.toContain("see:");
  expect(capped).toContain("… 3 more (rerun: acme check --full)");

  const full = textRenderer.render(run(entries), context(terminal, { argv: ["--full"] })).stdout;
  expect(full).not.toContain("more (rerun");
  expect(full).toContain(
    "warn  ACME010  Alias shadows a workspace package\n╰▶ see: https://acme.dev/ACME010\n",
  );
  expect(full?.match(/^(error|warn)\b/gm)).toEqual(["error", "error", "warn", "warn"]);
});

test("a failure renders as a tree on stderr", () => {
  const f = failure("action_required", "No project to check", {
    fix: "Pass the project root",
    missing: [
      { field: "root", flag: "--root", env: "ACME_ROOT" },
      { field: "mode", flag: "--mode", choices: ["fast", "full"] },
    ],
    rerun: "acme check --root .",
    docs: "https://acme.dev/check",
  });
  const chunk = textRenderer.render(
    run(diagnosticEntries, { failure: f, status: f.status }),
    context(terminal),
  );
  expect(chunk.stdout).toBeUndefined();
  expect(chunk.stderr).toBe(
    [
      "✖ No project to check",
      "├▶ fix: Pass the project root",
      "├▶ missing: --root (ACME_ROOT)",
      "├▶ missing: --mode, one of fast, full",
      "├▶ rerun: acme check --root .",
      "╰▶ see: https://acme.dev/check",
      "",
    ].join("\n"),
  );
});

test("a colored run contains ANSI and strips back to the golden", () => {
  const chunk = textRenderer.render(
    run([
      ...diagnosticEntries,
      { type: "next", command: "acme check --fix", reason: "applies 2 safe fixes" },
      explain,
    ]),
    context(actions, { color: true }),
  );
  expect(chunk.stdout).toContain("\u001B[");
  expect(stripVTControlCharacters(chunk.stdout ?? "")).toBe(golden("actions.stdout.txt"));
});

test("logs stream through entry unless --quiet; diagnostics never do", () => {
  const log: Entry = { type: "log", message: "Applied 2 fixes." };
  const state = run([]);
  expect(textRenderer.entry?.(log, state, context(terminal))).toEqual({
    stdout: "Applied 2 fixes.\n",
  });
  expect(
    textRenderer.entry?.(log, state, context(terminal, { argv: ["--quiet"] })),
  ).toBeUndefined();
  expect(textRenderer.entry?.(diagnosticEntries[0]!, state, context(terminal))).toBeUndefined();
  expect(textRenderer.render(run([log]), context(terminal)).stdout).not.toContain("Applied");
});
