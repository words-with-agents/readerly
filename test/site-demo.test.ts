// The landing demo on the docs site runs `acme check` in the browser; each reader it shows must print the goldens.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { describe, expect, it } from "vite-plus/test";
import { annotations, colorPerson } from "../docs/app/demo/hero.ts";
import {
  ansiToHtml,
  runCheck,
  type Run,
  type Scenario,
  type Stream,
} from "../docs/app/demo/run.ts";

const golden = (name: string) => readFileSync(join(import.meta.dirname, "golden", name), "utf8");

const off = { stdoutTTY: false, stderrTTY: false, stdinTTY: false, more: 0, argv: [] };
const tty = { stdoutTTY: true, stderrTTY: true, stdinTTY: true, more: 0, argv: [] };

/** Runs the demo to the end, answering each prompt with `answer`. */
async function demo(scenario: Scenario, answer = ""): Promise<Run> {
  let last: Run | undefined;
  let answered = false;
  const handle = runCheck(scenario, (run) => {
    last = run;
    if (run.prompting && !answered) {
      answered = true;
      queueMicrotask(() => handle.answer(answer));
    }
  });
  await handle.done;
  return last!;
}

const text = (run: Run, stream: Stream) =>
  stripVTControlCharacters(
    run.writes
      .filter((w) => w.stream === stream)
      .map((w) => w.text)
      .join(""),
  );

describe("the docs demo", () => {
  const cases: [string, Scenario, string, string][] = [
    [
      "a terminal",
      { ...tty, env: { TERM: "xterm-256color", NO_COLOR: "1" } },
      golden("terminal.stdout.txt"),
      golden("terminal.stderr.txt"),
    ],
    [
      "GitHub Actions",
      { ...off, env: { CI: "true", GITHUB_ACTIONS: "true" } },
      golden("actions.stdout.txt"),
      golden("actions.stderr.txt"),
    ],
    ["an agent", { ...off, env: { AI_AGENT: "claude-code" } }, golden("agent.stdout.txt"), ""],
    [
      "--format json",
      { ...off, env: {}, argv: ["--format", "json"] },
      golden("json.stdout.json"),
      "",
    ],
    [
      "--format jsonl",
      { ...off, env: {}, argv: ["--format", "jsonl"] },
      golden("jsonl.stdout.jsonl"),
      "",
    ],
  ];

  for (const [reader, scenario, stdout, stderr] of cases) {
    it(`prints the golden for ${reader}`, async () => {
      const run = await demo(scenario);
      expect(run.exitCode).toBe(1);
      expect(text(run, "stdout")).toBe(stdout);
      expect(text(run, "stderr")).toBe(stderr);
    });
  }

  it("colors the terminal and applies the fixes on y", async () => {
    const run = await demo({ ...tty, env: { TERM: "xterm-256color" } }, "y");
    const stdout = run.writes
      .filter((w) => w.stream === "stdout")
      .map((w) => w.text)
      .join("");
    expect(stdout).not.toBe(stripVTControlCharacters(stdout));
    expect(stdout).toContain("Applied 2 fixes.");
    expect(text(run, "echo")).toBe("y\n");
  });

  it("the landing hero colors the person's output as the colored run does", async () => {
    const run = await demo({ ...tty, env: { TERM: "xterm-256color" } }, "n");
    const colored = run.writes.map((w) => w.text).join("");
    expect(colorPerson(`$ acme check\n${stripVTControlCharacters(colored)}`)).toBe(
      `<span class="rl-dim">$</span> acme check\n${ansiToHtml(colored)}`,
    );
  });

  it("the landing hero reads GitHub Actions lines as annotations", () => {
    expect(annotations(golden("actions.stderr.txt"))).toEqual([
      {
        level: "error",
        title: "ACME001",
        file: "src/app.ts",
        line: "14",
        message: "Route handler reads process.env at module scope",
      },
      {
        level: "error",
        title: "ACME004",
        file: "src/db.ts",
        line: "3",
        message: "Top-level await in a server entry",
      },
      {
        level: "warning",
        title: "ACME010",
        file: "vite.config.ts",
        line: "8",
        message: "Alias shadows a workspace package",
      },
    ]);
  });
});
