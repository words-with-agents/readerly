// A real `nuxt build` of docs/ (Nuxt 4.7.0), recorded with READERLY_RECORD (see docs/nuxt.config.ts),
// replayed through consolaCollector for a coding agent. raw.txt is what the same build printed.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { type ConsolaLogLike, consolaCollector } from "../src/consola.ts";

const read = (...path: string[]) => readFileSync(join(import.meta.dirname, ...path), "utf8");

const records: ConsolaLogLike[] = read("fixtures/nuxt-build/records.jsonl")
  .trim()
  .split("\n")
  .map((line) => {
    const record = JSON.parse(line) as Omit<ConsolaLogLike, "date"> & { date: string };
    return { ...record, date: new Date(record.date) };
  });

function replay() {
  let stdout = "";
  let full = "";
  const { reporter, end } = consolaCollector({
    tool: "nuxt",
    command: "build",
    io: {
      env: { AI_AGENT: "claude-code" },
      stdout: { write: (chunk) => ((stdout += chunk), true) },
      stderr: { write: () => expect.fail("the report goes to stdout") },
    },
    full: { path: ".nuxt/build.log", write: (chunk) => void (full += chunk) },
  });
  for (const record of records) reporter.log(record, { options: {} });
  const exit = end();
  return { stdout, full, exit };
}

describe("a recorded nuxt build, for an agent", () => {
  const run = replay();

  it("prints the golden report and keeps the full log", () => {
    expect(run.stdout).toBe(read("golden/nuxt-build/agent.stdout.txt"));
    expect(run.full).toBe(read("golden/nuxt-build/full.txt"));
    expect(run.exit).toBe(0);
  });

  it("opens with the verdict and ends with the pointer to the full log", () => {
    const lines = run.stdout.trimEnd().split("\n");
    expect(lines[0]).toMatch(/^nuxt build: ok\. 6 warnings from 27 logs in \d+m \d+s\.$/);
    expect(lines.at(-1)).toBe(
      `next: cat .nuxt/build.log   (all ${run.full.split("\n").length - 1} log lines)`,
    );
  });

  it("has a row for a Nuxt diagnostic code", () => {
    expect(run.stdout).toMatch(/^warn NUXT_B9002 2 Nitro v2 handlers have no `route`/m);
  });

  it("collapses the externalized-module warnings into one row", () => {
    const rows = run.stdout.split("\n").filter((line) => line.includes("has been externalized"));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatch(/^warn plugin rolldown:vite-resolve .* \(\+9 more\)$/);
  });

  it("keeps backticks", () => {
    expect(run.stdout).toContain("`addCustomTab`");
    expect(run.full).toContain("`onDevtoolsReady((ctx) => ctx.docks.register(...))`");
  });

  it("is a fraction of what the build printed", () => {
    const raw = read("fixtures/nuxt-build/raw.txt");
    expect(run.stdout.length).toBeLessThan(2500);
    expect(run.stdout.length).toBeLessThan(raw.length / 5);
    expect(run.stdout.split("\n")).toHaveLength(9);
  });
});
