import { describe, expect, it } from "vite-plus/test";
import { FailureError } from "../src/envelope.ts";
import { formatEnvName, readerFlags, resolveProfile } from "../src/profile.ts";
import type { Detection, Env, Reader } from "../src/types.ts";

function detection(reader: Reader, tty: boolean, extra: Partial<Detection> = {}): Detection {
  return {
    reader,
    reason: {
      agent: "marker:CLAUDECODE",
      ci: "CI",
      terminal: "stdout is a TTY",
      pipe: "stdout is not a TTY",
    }[reader],
    stdout: { isTTY: tty, columns: tty ? 120 : undefined },
    stderr: { isTTY: tty },
    stdin: { isTTY: tty },
    ...extra,
  };
}

const terminal = detection("terminal", true);
const claude = detection("agent", false, { agent: { id: "claude-code", strength: "strong" } });
const gemini = detection("agent", true, {
  reason: "marker:GEMINI_CLI",
  agent: { id: "gemini", strength: "strong" },
});
const actions = detection("ci", false, { ci: { name: "github-actions" } });
const pipe = detection("pipe", false);

const termEnv: Env = { TERM: "xterm-256color" };
const actionsEnv: Env = { CI: "true", GITHUB_ACTIONS: "true" };

function profile(argv: string[], d: Detection, env: Env = termEnv) {
  return resolveProfile({ tool: "vite-doctor", argv, detection: d, env });
}

function usageError(run: () => unknown): FailureError {
  try {
    run();
  } catch (error) {
    if (error instanceof FailureError) return error;
    throw error;
  }
  throw new Error("expected a FailureError");
}

describe("formatEnvName", () => {
  it.each([
    ["vite-doctor", "VITE_DOCTOR_FORMAT"],
    ["loadsheet", "LOADSHEET_FORMAT"],
    ["glosslint", "GLOSSLINT_FORMAT"],
    ["@acme/my.tool2", "_ACME_MY_TOOL2_FORMAT"],
  ])("%s → %s", (tool, name) => {
    expect(formatEnvName(tool)).toBe(name);
  });
});

describe("one command, five readers", () => {
  it.each([
    {
      reader: "person at a terminal",
      argv: [],
      d: terminal,
      env: termEnv,
      want: { format: "text", color: true, interactive: true, budget: Infinity },
      annotations: undefined,
    },
    {
      reader: "agent",
      argv: [],
      d: claude,
      env: { CLAUDECODE: "1" },
      want: { format: "agent", color: false, interactive: false, budget: 8000 },
      annotations: undefined,
    },
    {
      reader: "GitHub Actions",
      argv: [],
      d: actions,
      env: actionsEnv,
      want: { format: "text", color: false, interactive: false, budget: Infinity },
      annotations: "github",
    },
    {
      reader: "--format json",
      argv: ["--format", "json"],
      d: terminal,
      env: termEnv,
      want: { format: "json", color: false, interactive: false, budget: Infinity },
      annotations: undefined,
    },
    {
      reader: "--format jsonl",
      argv: ["--format", "jsonl"],
      d: terminal,
      env: termEnv,
      want: { format: "jsonl", color: false, interactive: false, budget: Infinity },
      annotations: undefined,
    },
  ])("$reader", ({ argv, d, env, want, annotations }) => {
    const p = profile(argv, d, env);
    expect(p).toMatchObject(want);
    expect(p.annotations).toBe(annotations);
    expect(p.detection).toBe(d);
  });
});

describe("format precedence", () => {
  const readers = { terminal, agent: claude, ci: actions, pipe };
  const flagCases: [argv: string[], format: string | undefined, why: string | undefined][] = [
    [[], undefined, undefined],
    [["--format", "text"], "text", "--format"],
    [["--format=agent"], "agent", "--format"],
    [["--json"], "json", "--json"],
    [["--json", "--format", "jsonl"], "jsonl", "--format"],
  ];
  const envCases: [value: string | undefined, valid: boolean][] = [
    [undefined, false],
    ["jsonl", true],
    ["xml", false],
  ];
  const cases = flagCases.flatMap(([argv, flagFormat, flagWhy]) =>
    envCases.flatMap(([envValue, envValid]) =>
      Object.entries(readers).map(([name, d]) => {
        const detected = d.reader === "agent" ? "agent" : "text";
        const format = flagFormat ?? (envValid ? envValue : detected);
        const why =
          flagWhy ?? (envValid ? "VITE_DOCTOR_FORMAT" : `detected ${d.reader} (${d.reason})`);
        return { argv, envValue, name, d, format, why };
      }),
    ),
  );

  it.each(cases)("$argv with VITE_DOCTOR_FORMAT=$envValue for $name → $format", (c) => {
    const p = profile(c.argv, c.d, { ...termEnv, VITE_DOCTOR_FORMAT: c.envValue });
    expect(p.format).toBe(c.format);
    expect(p.why.format).toContain(c.why);
  });

  it("covers flag × env × reader", () => {
    expect(cases).toHaveLength(5 * 3 * 4);
  });

  it("notes an ignored env value", () => {
    const p = profile([], terminal, { VITE_DOCTOR_FORMAT: "xml" });
    expect(p.format).toBe("text");
    expect(p.why.format).toBe(
      "VITE_DOCTOR_FORMAT=xml ignored, not one of text, agent, json, jsonl; detected terminal (stdout is a TTY)",
    );
  });

  it("accepts the tool's own formats from the flag and the env", () => {
    const run = (argv: string[], env: Env) =>
      resolveProfile({ tool: "vite-doctor", argv, detection: pipe, env, formats: ["sarif"] })
        .format;
    expect(run(["--format", "sarif"], {})).toBe("sarif");
    expect(run([], { VITE_DOCTOR_FORMAT: "sarif" })).toBe("sarif");
    expect(profile([], pipe, { VITE_DOCTOR_FORMAT: "sarif" }).format).toBe("text");
  });

  it("takes parsed flags as well as argv", () => {
    const flags = readerFlags(["--format", "json"]);
    expect(resolveProfile({ tool: "t", flags, detection: pipe, env: {} }).format).toBe("json");
  });
});

describe("usage failures", () => {
  it.each([
    [["--format", "xml"], "--format xml is not a format. Use one of: text, agent, json, jsonl."],
    [["--format"], "--format needs a value. Use one of: text, agent, json, jsonl."],
    [["--max-chars", "0"], "--max-chars 0 is not a positive integer."],
    [["--max-chars=-5"], "--max-chars -5 is not a positive integer."],
    [["--max-chars", "1.5"], "--max-chars 1.5 is not a positive integer."],
    [["--max-chars", "lots"], "--max-chars lots is not a positive integer."],
    [["--max-chars", "9".repeat(400)], `--max-chars ${"9".repeat(400)} is not a positive integer.`],
    [
      ["--max-chars", "9007199254740993"],
      "--max-chars 9007199254740993 is not a positive integer.",
    ],
    [["--max-chars"], "--max-chars needs a value."],
    [["--full", "--max-chars", "0"], "--max-chars 0 is not a positive integer."],
  ])("%j", (argv, message) => {
    const error = usageError(() => profile(argv, terminal));
    expect(error.message).toBe(message);
    expect(error.failure).toMatchObject({
      kind: "usage",
      status: "failed",
      exitCode: 2,
      error: { message },
    });
  });

  it("names the tool's own formats among the valid values", () => {
    const error = usageError(() =>
      resolveProfile({
        tool: "t",
        argv: ["--format=xml"],
        detection: pipe,
        env: {},
        formats: ["sarif"],
      }),
    );
    expect(error.message).toContain("text, agent, json, jsonl, sarif");
  });
});

describe("interactive", () => {
  it("is off for an agent in a real TTY even with --format text", () => {
    const p = profile(["--format", "text"], gemini, { GEMINI_CLI: "1", TERM: "xterm-256color" });
    expect(p.format).toBe("text");
    expect(p.interactive).toBe(false);
    expect(p.budget).toBe(8000);
    expect(p.why.interactive).toBe("reader is agent");
  });

  it.each([
    ["--no-input", ["--no-input"], terminal],
    ["--non-interactive", ["--non-interactive"], terminal],
    ["piped stdin", [], { ...terminal, stdin: { isTTY: false } }],
    ["redirected stderr", [], { ...terminal, stderr: { isTTY: false } }],
    ["a pipe", [], pipe],
    ["CI", [], actions],
  ])("is off with %s", (_name, argv, d) => {
    expect(profile(argv, d).interactive).toBe(false);
  });
});

describe("budget", () => {
  it.each<[string, string[], Detection, number]>([
    ["agent format", [], claude, 8000],
    ["agent reader on --format text", ["--format", "text"], claude, 8000],
    ["agent reader on --json", ["--json"], claude, Infinity],
    ["--full lifts it", ["--full"], claude, Infinity],
    ["--full beats --max-chars", ["--max-chars", "10", "--full"], claude, Infinity],
    ["--max-chars for an agent", ["--max-chars", "500"], claude, 500],
    ["--max-chars at a terminal", ["--max-chars=500"], terminal, 500],
    ["--format agent at a terminal", ["--format", "agent"], terminal, 8000],
    ["terminal", [], terminal, Infinity],
    ["pipe", [], pipe, Infinity],
  ])("%s", (_name, argv, d, budget) => {
    const p = resolveProfile({ tool: "t", argv, detection: d, env: {} });
    expect(p.budget).toBe(budget);
  });

  it("passes --full and --yes through", () => {
    expect(profile(["--full", "-y"], terminal)).toMatchObject({ full: true, yes: true });
    expect(profile([], terminal)).toMatchObject({ full: false, yes: false });
  });
});

describe("color", () => {
  it.each<[string, string[], Detection, Env, boolean, string]>([
    ["terminal", [], terminal, termEnv, true, "stdout is a TTY"],
    ["TERM=dumb", [], terminal, { TERM: "dumb" }, false, "TERM=dumb"],
    ["NO_COLOR", [], terminal, { NO_COLOR: "1" }, false, "NO_COLOR"],
    [
      "FORCE_COLOR beats NO_COLOR",
      [],
      pipe,
      { FORCE_COLOR: "1", NO_COLOR: "1" },
      true,
      "FORCE_COLOR=1",
    ],
    ["--color on a pipe", ["--color"], pipe, {}, true, "--color"],
    [
      "--no-color at a terminal",
      ["--no-color"],
      terminal,
      { FORCE_COLOR: "1" },
      false,
      "--no-color",
    ],
    [
      "--color with --format agent",
      ["--color", "--format", "agent"],
      terminal,
      {},
      false,
      "format agent",
    ],
    ["FORCE_COLOR with --json", ["--json"], terminal, { FORCE_COLOR: "1" }, false, "format json"],
    ["--color with jsonl", ["--color", "--format=jsonl"], terminal, {}, false, "format jsonl"],
  ])("%s", (_name, argv, d, env, color, why) => {
    const p = profile(argv, d, env);
    expect(p.color).toBe(color);
    expect(p.why.color).toBe(why);
  });
});

describe("verbosity", () => {
  it.each([
    [[], "normal"],
    [["--verbose"], "verbose"],
    [["--quiet"], "quiet"],
    [["--quiet", "--verbose"], "verbose"],
    [["--verbose", "--quiet"], "quiet"],
    [["-v", "-q"], "normal"],
  ])("%j → %s, the last one given wins", (argv, verbosity) => {
    expect(profile(argv, terminal).verbosity).toBe(verbosity);
  });
});

describe("annotations", () => {
  it.each<[string, string[], Detection, Env, "github" | undefined]>([
    ["GitHub Actions text", [], actions, actionsEnv, "github"],
    ["GitHub Actions json", ["--json"], actions, actionsEnv, undefined],
    ["other CI", [], { ...actions, ci: { name: "gitlab" } }, { CI: "true" }, undefined],
    ["GITHUB_ACTIONS outside CI reader", ["--format", "text"], claude, actionsEnv, undefined],
    ["detected Actions without GITHUB_ACTIONS in env", [], actions, { CI: "true" }, "github"],
    [
      "GITHUB_ACTIONS in env, other CI detected",
      [],
      { ...actions, ci: { name: "gitlab" } },
      actionsEnv,
      undefined,
    ],
  ])("%s", (_name, argv, d, env, annotations) => {
    expect(profile(argv, d, env).annotations).toBe(annotations);
  });
});
