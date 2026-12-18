import { describe, expect, it } from "vite-plus/test";
import { detect } from "../src/detect.ts";
import { readerFlags, resolveProfile } from "../src/profile.ts";
import { canPrompt } from "../src/prompt.ts";
import type { AgentInfo, Env, Failure, Format, Reader } from "../src/types.ts";

interface Tty {
  stdout: boolean;
  stderr: boolean;
  stdin: boolean;
}

interface Expected {
  reader: Reader;
  agent?: Pick<AgentInfo, "id" | "strength">;
  format: Format;
  /** Left out where the spec does not settle it. */
  color?: boolean;
  interactive: boolean;
  budget: number;
  annotations?: "github";
  full?: boolean;
}

interface Row {
  name: string;
  env: Env;
  tty: Tty;
  argv?: readonly string[];
  expected: Expected;
}

const terminal: Tty = { stdout: true, stderr: true, stdin: true };
const pipe: Tty = { stdout: false, stderr: false, stdin: false };
const shell: Env = { TERM: "xterm-256color" };
const claude: Env = { CLAUDECODE: "1", AI_AGENT: "claude-code_2-1-332_agent" };
const actions: Env = { CI: "true", GITHUB_ACTIONS: "true" };
const person: Expected = {
  reader: "terminal",
  format: "text",
  color: true,
  interactive: true,
  budget: Infinity,
};

const rows: Row[] = [
  { name: "person in a TTY", env: shell, tty: terminal, expected: person },
  {
    name: "person with NO_COLOR",
    env: { ...shell, NO_COLOR: "1" },
    tty: terminal,
    expected: { ...person, color: false },
  },
  {
    name: "FORCE_COLOR=1 beats NO_COLOR=1",
    env: { ...shell, NO_COLOR: "1", FORCE_COLOR: "1" },
    tty: terminal,
    expected: person,
  },
  {
    name: "FORCE_COLOR=0 in a TTY turns color off",
    env: { ...shell, FORCE_COLOR: "0" },
    tty: terminal,
    expected: { ...person, color: false },
  },
  {
    name: "TERM=dumb in a TTY has no color",
    env: { TERM: "dumb" },
    tty: terminal,
    expected: { ...person, color: false },
  },
  {
    name: "--no-color in a TTY",
    env: shell,
    tty: terminal,
    argv: ["--no-color"],
    expected: { ...person, color: false },
  },
  {
    name: "--color in a pipe",
    env: {},
    tty: pipe,
    argv: ["--color"],
    expected: { reader: "pipe", format: "text", color: true, interactive: false, budget: Infinity },
  },
  {
    name: "Claude Code in a pipe",
    env: claude,
    tty: pipe,
    expected: {
      reader: "agent",
      agent: { id: "claude-code", strength: "declared" },
      format: "agent",
      color: false,
      interactive: false,
      budget: 8000,
    },
  },
  {
    name: "Claude Code with --color still has no color",
    env: { ...claude, FORCE_COLOR: "1" },
    tty: pipe,
    argv: ["--color"],
    expected: {
      reader: "agent",
      agent: { id: "claude-code", strength: "declared" },
      format: "agent",
      color: false,
      interactive: false,
      budget: 8000,
    },
  },
  {
    name: "Gemini CLI in a real TTY",
    env: { ...shell, GEMINI_CLI: "1" },
    tty: terminal,
    expected: {
      reader: "agent",
      agent: { id: "gemini-cli", strength: "strong" },
      format: "agent",
      color: false,
      interactive: false,
      budget: 8000,
    },
  },
  {
    name: "Gemini CLI with --format text still never prompts",
    env: { ...shell, GEMINI_CLI: "1" },
    tty: terminal,
    argv: ["--format", "text"],
    expected: {
      reader: "agent",
      agent: { id: "gemini-cli", strength: "strong" },
      format: "text",
      interactive: false,
      budget: 8000,
    },
  },
  {
    name: "Codex in a Cursor terminal is Codex",
    env: { CODEX_THREAD_ID: "t-1", CURSOR_TRACE_ID: "abc", TERM_PROGRAM: "vscode" },
    tty: pipe,
    expected: {
      reader: "agent",
      agent: { id: "codex", strength: "strong" },
      format: "agent",
      color: false,
      interactive: false,
      budget: 8000,
    },
  },
  {
    name: "person in a Cursor terminal",
    env: { ...shell, CURSOR_TRACE_ID: "abc", TERM_PROGRAM: "vscode" },
    tty: terminal,
    expected: person,
  },
  {
    name: "leaked tmux: AI_AGENT=0 skips CLAUDECODE",
    env: { ...shell, AI_AGENT: "0", CLAUDECODE: "1" },
    tty: terminal,
    expected: person,
  },
  {
    name: "GitHub Actions",
    env: actions,
    tty: pipe,
    expected: {
      reader: "ci",
      format: "text",
      color: false,
      interactive: false,
      budget: Infinity,
      annotations: "github",
    },
  },
  {
    name: "Claude Code on GitHub Actions",
    env: { ...actions, ...claude },
    tty: pipe,
    expected: {
      reader: "agent",
      agent: { id: "claude-code", strength: "declared" },
      format: "agent",
      color: false,
      interactive: false,
      budget: 8000,
    },
  },
  {
    name: "weak marker in CI is CI",
    env: { CI: "true", CURSOR_TRACE_ID: "abc" },
    tty: pipe,
    expected: { reader: "ci", format: "text", color: false, interactive: false, budget: Infinity },
  },
  {
    name: "weak marker in a pipe is a weak agent",
    env: { CURSOR_TRACE_ID: "abc" },
    tty: pipe,
    expected: {
      reader: "agent",
      agent: { id: "cursor", strength: "weak" },
      format: "agent",
      color: false,
      interactive: false,
      budget: 8000,
    },
  },
  {
    name: "plain pipe",
    env: {},
    tty: pipe,
    expected: {
      reader: "pipe",
      format: "text",
      color: false,
      interactive: false,
      budget: Infinity,
    },
  },
  {
    name: "--json in a TTY",
    env: shell,
    tty: terminal,
    argv: ["--json"],
    expected: { ...person, format: "json", color: false, interactive: false },
  },
  {
    name: "--format jsonl in a TTY",
    env: shell,
    tty: terminal,
    argv: ["--format", "jsonl"],
    expected: { ...person, format: "jsonl", color: false, interactive: false },
  },
  {
    name: "--format text beats --json",
    env: shell,
    tty: terminal,
    argv: ["--json", "--format", "text"],
    expected: person,
  },
  {
    name: "ACME_FORMAT=json",
    env: { ...shell, ACME_FORMAT: "json" },
    tty: terminal,
    expected: { ...person, format: "json", color: false, interactive: false },
  },
  {
    name: "--format text beats ACME_FORMAT",
    env: { ...shell, ACME_FORMAT: "json" },
    tty: terminal,
    argv: ["--format", "text"],
    expected: person,
  },
  {
    name: "invalid ACME_FORMAT is ignored",
    env: { ...shell, ACME_FORMAT: "bogus" },
    tty: terminal,
    expected: person,
  },
  {
    name: "--full under an agent lifts the budget",
    env: claude,
    tty: pipe,
    argv: ["--full"],
    expected: {
      reader: "agent",
      agent: { id: "claude-code", strength: "declared" },
      format: "agent",
      color: false,
      interactive: false,
      budget: Infinity,
      full: true,
    },
  },
  {
    name: "--max-chars 500 under an agent",
    env: claude,
    tty: pipe,
    argv: ["--max-chars", "500"],
    expected: {
      reader: "agent",
      agent: { id: "claude-code", strength: "declared" },
      format: "agent",
      color: false,
      interactive: false,
      budget: 500,
    },
  },
  {
    name: "--no-input in a TTY",
    env: shell,
    tty: terminal,
    argv: ["--no-input"],
    expected: { ...person, interactive: false },
  },
  {
    name: "stdin piped into a terminal command cannot prompt",
    env: shell,
    tty: { stdout: true, stderr: true, stdin: false },
    expected: { ...person, interactive: false },
  },
];

function profileFor(env: Env, tty: Tty, argv: readonly string[] = []) {
  const detection = detect({
    env,
    stdout: { isTTY: tty.stdout },
    stderr: { isTTY: tty.stderr },
    stdin: { isTTY: tty.stdin },
  });
  return resolveProfile({ tool: "acme", flags: readerFlags(argv), detection, env });
}

describe("reader matrix", () => {
  it.each(rows)("$name", ({ env, tty, argv, expected }) => {
    const profile = profileFor(env, tty, argv);
    const actual: Expected = {
      reader: profile.detection.reader,
      format: profile.format,
      interactive: profile.interactive,
      budget: profile.budget,
    };
    if (profile.detection.agent) {
      actual.agent = {
        id: profile.detection.agent.id,
        strength: profile.detection.agent.strength,
      };
    }
    if (expected.color !== undefined) actual.color = profile.color;
    if (profile.annotations) actual.annotations = profile.annotations;
    if (expected.full !== undefined) actual.full = profile.full;
    expect(actual).toEqual(expected);
  });

  // A format picked from env (`ACME_FORMAT=json`) is not in a detection, so those rows are left to profile.interactive.
  it.each(rows.filter((row) => row.argv === undefined && row.expected.format === "text"))(
    "canPrompt matches profile.interactive without flags: $name",
    ({ env, tty }) => {
      const profile = profileFor(env, tty);
      expect(canPrompt(profile.detection)).toBe(profile.interactive);
    },
  );

  it("rejects --format bogus as a usage failure with exit code 2", () => {
    let thrown: unknown;
    try {
      profileFor(shell, terminal, ["--format", "bogus"]);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(Error);
    const failure = (thrown as { failure?: Failure }).failure;
    expect(failure?.kind).toBe("usage");
    expect(failure?.exitCode).toBe(2);
  });

  it("leaves -v in rest and does not turn on verbose", () => {
    const flags = readerFlags(["-v"]);
    expect(flags.verbose).toBe(false);
    expect(flags.rest).toEqual(["-v"]);
    expect(profileFor(shell, terminal, ["-v"]).verbosity).toBe("normal");
  });

  it("--verbose is long-form only", () => {
    expect(profileFor(shell, terminal, ["--verbose"]).verbosity).toBe("verbose");
  });
});
