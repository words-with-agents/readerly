// The docs site's demo runs test/golden/check.ts in the browser; each reader it shows must print the goldens.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { describe, expect, it } from "vite-plus/test";
import { commandLine, parseScript, readers, run, streamText } from "../docs/app/demo/run.ts";

const golden = (name: string) => readFileSync(join(import.meta.dirname, "golden", name), "utf8");

const expected: Record<string, { stdout: string; stderr: string; reader: string }> = {
  terminal: {
    stdout: golden("terminal.stdout.txt"),
    stderr: golden("terminal.stderr.txt"),
    reader: "terminal",
  },
  actions: {
    stdout: golden("actions.stdout.txt"),
    stderr: golden("actions.stderr.txt"),
    reader: "ci",
  },
  agent: { stdout: golden("agent.stdout.txt"), stderr: "", reader: "agent" },
  json: { stdout: golden("json.stdout.json"), stderr: "", reader: "pipe" },
  jsonl: { stdout: golden("jsonl.stdout.jsonl"), stderr: "", reader: "pipe" },
};

describe("the docs demo", () => {
  for (const reader of readers) {
    it(`shows the ${reader.label} golden`, async () => {
      const result = await run(reader, { answer: () => "" });
      const want = expected[reader.id];
      expect(result.exitCode).toBe(1);
      expect(result.reader).toBe(want?.reader);
      expect(stripVTControlCharacters(streamText(result.writes, "stdout"))).toBe(want?.stdout);
      expect(stripVTControlCharacters(streamText(result.writes, "stderr"))).toBe(want?.stderr);
    });
  }

  it("colors the terminal reader and applies the fixes on y", async () => {
    const result = await run(readers[0]!, { answer: () => "y" });
    const stdout = streamText(result.writes, "stdout");
    expect(stdout).not.toBe(stripVTControlCharacters(stdout));
    expect(stdout).toContain("Applied 2 fixes.");
  });

  it("reads the playground script like a shell", () => {
    const runs = parseScript(
      [
        "# comment",
        "export NO_COLOR=1",
        "acme check",
        "AI_AGENT=claude-code acme check --max-chars 200 | cat",
        "acme check --format json > out.json",
        "ls",
      ].join("\n"),
    );
    expect(runs.map((r) => r.invocation)).toEqual([
      { env: { NO_COLOR: "1" }, argv: [], tty: true },
      { env: { NO_COLOR: "1", AI_AGENT: "claude-code" }, argv: ["--max-chars", "200"], tty: false },
      { env: { NO_COLOR: "1" }, argv: ["--format", "json"], tty: false },
    ]);
    expect(commandLine(runs[1]!.invocation)).toBe(
      "NO_COLOR=1 AI_AGENT=claude-code acme check --max-chars 200 | cat",
    );
  });
});
