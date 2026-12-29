import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { ciName, detect, hosts, type DetectInput } from "../src/detect.ts";
import type { Env } from "../src/types.ts";

interface Fixture {
  source: string;
  env: Env;
  stdout: { isTTY: boolean; columns?: number };
}

function fixture(name: string): DetectInput {
  const path = join(import.meta.dirname, "fixtures", "env", `${name}.json`);
  const { env, stdout } = JSON.parse(readFileSync(path, "utf8")) as Fixture;
  return { env, stdout, stderr: { isTTY: stdout.isTTY }, stdin: { isTTY: stdout.isTTY } };
}

function run(env: Env, isTTY = false): ReturnType<typeof detect> {
  return detect({ env, stdout: { isTTY }, stderr: { isTTY }, stdin: { isTTY } });
}

describe("detect on real harness envs", () => {
  it("Claude Code in a wrapper app: declared, with session, effort and the wrapper", () => {
    const d = detect(fixture("claude-code-wrapped"));
    expect(d.reader).toBe("agent");
    expect(d.reason).toBe("AI_AGENT");
    expect(d.agent).toEqual({
      id: "claude-code",
      raw: "claude-code_2-1-332_agent",
      version: "2.1.332",
      mode: "agent",
      strength: "declared",
      sessionId: "7a3e9b10-4c2d-4e8f-9a1b-2c3d4e5f6a7b",
      effort: "high",
      wrapper: { id: "t3-code", threadId: "mcp:1d2e3f4a-5b6c-4d7e-8f90-a1b2c3d4e5f6" },
    });
    expect(d.ci).toBeUndefined();
  });

  it("Codex 0.172: strong marker, and CODEX_CI is not CI", () => {
    const d = detect(fixture("codex-0.172"));
    expect(d.reader).toBe("agent");
    expect(d.reason).toBe("marker:CODEX_THREAD_ID");
    expect(d.agent).toMatchObject({ id: "codex", strength: "strong" });
    expect(d.agent?.sessionId).toBe("019a7c3e-5d2b-7f10-9c4e-2b8d1a6f0e33");
    expect(d.ci).toBeUndefined();
  });

  it("Gemini CLI in a real TTY is still an agent", () => {
    const d = detect(fixture("gemini-tty"));
    expect(d.reader).toBe("agent");
    expect(d.reason).toBe("marker:GEMINI_CLI");
    expect(d.agent).toEqual({ id: "gemini-cli", strength: "strong" });
    expect(d.stdout).toEqual({ isTTY: true, columns: 120 });
  });

  it("OpenCode: the strong OPENCODE marker beats the weak AGENT=1", () => {
    const d = detect(fixture("opencode"));
    expect(d.reason).toBe("marker:OPENCODE");
    expect(d.agent).toEqual({ id: "opencode", strength: "strong", sessionId: "ses_4f2a9c1e7b3d" });
  });

  it("Cursor CLI", () => {
    const d = detect(fixture("cursor-cli"));
    expect(d.reason).toBe("marker:CURSOR_AGENT");
    expect(d.agent).toMatchObject({ id: "cursor", strength: "strong" });
    expect(d.agent?.sessionId).toBe("c0f1e2d3-4b5a-6978-8a9b-0c1d2e3f4a5b");
  });

  it("a person in a Cursor terminal stays a terminal", () => {
    const d = detect(fixture("cursor-human-terminal"));
    expect(d.reader).toBe("terminal");
    expect(d.reason).toBe("stdout.isTTY");
    expect(d.agent).toBeUndefined();
  });

  it("Codex inside a Cursor terminal is Codex", () => {
    const d = detect(fixture("codex-in-cursor"));
    expect(d.agent).toMatchObject({ id: "codex", strength: "strong" });
    expect(d.reason).toBe("marker:CODEX_THREAD_ID");
  });

  it("a leaked tmux shell with AI_AGENT=0 is a terminal despite CLAUDECODE=1", () => {
    const d = detect(fixture("tmux-leaked"));
    expect(d.reader).toBe("terminal");
    expect(d.reason).toBe("stdout.isTTY");
    expect(d.agent).toBeUndefined();
  });

  it("GitHub Actions", () => {
    const d = detect(fixture("github-actions"));
    expect(d.reader).toBe("ci");
    expect(d.reason).toBe("CI:github-actions");
    expect(d.ci).toEqual({ name: "github-actions" });
  });

  it("Claude Code inside GitHub Actions is an agent and still reports the CI", () => {
    const d = detect(fixture("github-actions-claude"));
    expect(d.reader).toBe("agent");
    expect(d.agent).toMatchObject({ id: "claude-code", strength: "declared" });
    expect(d.ci).toEqual({ name: "github-actions" });
  });
});

describe("detection order", () => {
  it("a weak marker in CI leaves the reader ci", () => {
    const d = run({ CI: "true", GITHUB_ACTIONS: "true", CURSOR_TRACE_ID: "x" });
    expect(d.reader).toBe("ci");
    expect(d.agent).toBeUndefined();
  });

  it("a weak marker in a pipe makes a weak agent", () => {
    const d = run({ CURSOR_TRACE_ID: "x" });
    expect(d.reader).toBe("agent");
    expect(d.reason).toBe("weak:CURSOR_TRACE_ID");
    expect(d.agent).toEqual({ id: "cursor", strength: "weak" });
  });

  it("a strong marker wins in CI and in a TTY", () => {
    expect(run({ CI: "1", CLINE_ACTIVE: "true" }).agent?.id).toBe("cline");
    expect(run({ CLINE_ACTIVE: "true" }, true).reader).toBe("agent");
  });

  it("bare AGENT names its harness when it can", () => {
    expect(run({ AGENT: "goose" }).agent).toEqual({ id: "goose", strength: "weak" });
    expect(run({ AGENT: "amp" }).agent).toEqual({ id: "amp", strength: "weak" });
    expect(run({ AGENT: "1" })).toMatchObject({ reason: "weak:AGENT", agent: { id: "unknown" } });
    expect(run({ AGENT: "0" }).reader).toBe("pipe");
  });

  it("recognizes the Goose shell on a terminal only with both markers", () => {
    const shell = { AGENT: "goose", GOOSE_TERMINAL: "1" };
    expect(run({ ...shell, CURSOR_TRACE_ID: "x" }).reason).toBe("marker:GOOSE_TERMINAL");
    expect(run({ ...shell, CLAUDECODE: "1" }).reason).toBe("marker:CLAUDECODE");
    expect(run(shell, true).agent).toEqual({ id: "goose", strength: "strong" });
    expect(run({ AGENT: "goose" }, true).reader).toBe("terminal");
    expect(run({ GOOSE_TERMINAL: "1" }, true).reader).toBe("terminal");
    expect(run({ ...shell, AI_AGENT: "0" }, true).reader).toBe("terminal");
    expect(run({ ...shell, AI_AGENT: "codex" }, true).agent?.id).toBe("codex");
  });

  it("a wrapper's thread alone is not an agent", () => {
    expect(run({ T3CODE_THREAD_ID: "t-1" }).reader).toBe("pipe");
  });

  it("Grok's unverified markers are weak", () => {
    expect(run({ GROK_AGENT_ID: "g" }).agent).toMatchObject({ id: "grok", strength: "weak" });
    expect(hosts.find((row) => row.id === "grok")?.verified).toBe(false);
  });

  it("TERM_PROGRAM=kiro is weak and needs that exact value", () => {
    expect(run({ TERM_PROGRAM: "kiro" }).agent?.id).toBe("kiro-cli");
    expect(run({ TERM_PROGRAM: "vscode" }).reader).toBe("pipe");
  });

  it("AI_AGENT falsy skips the weak markers too", () => {
    expect(run({ AI_AGENT: " Off ", CURSOR_TRACE_ID: "x" }).reader).toBe("pipe");
    expect(run({ AI_AGENT: "", CI: "true", CLAUDECODE: "1" }).reader).toBe("ci");
  });

  it("the caller override beats everything", () => {
    expect(run({ AI_AGENT: "codex" }, true)).toMatchObject({ reason: "AI_AGENT" });
    expect(
      detect({ env: { CLAUDECODE: "1" }, stdout: { isTTY: true }, agent: false }),
    ).toMatchObject({
      reader: "terminal",
      reason: "override",
    });
    expect(detect({ env: {}, stdout: { isTTY: true }, agent: true })).toMatchObject({
      reader: "agent",
      reason: "override",
    });
    expect(detect({ env: { CODEX_CI: "1" }, agent: true }).agent?.id).toBe("codex");
  });

  it("the agent override attaches only the markers detection would trust", () => {
    const over = (env: Env, isTTY = false) => detect({ env, stdout: { isTTY }, agent: true });
    expect(over({ AI_AGENT: "0", CLAUDECODE: "1" }).agent).toBeUndefined();
    expect(over({ AI_AGENT: "off", CURSOR_TRACE_ID: "x" }).agent).toBeUndefined();
    expect(over({ CURSOR_TRACE_ID: "x" }, true).agent).toBeUndefined();
    expect(over({ CI: "true", CURSOR_TRACE_ID: "x" }).agent).toBeUndefined();
    expect(over({ CURSOR_TRACE_ID: "x" }).agent).toMatchObject({ id: "cursor", strength: "weak" });
    expect(over({ CLAUDECODE: "1", CI: "true" }, true).agent).toMatchObject({
      id: "claude-code",
      strength: "strong",
    });
    for (const d of [over({ AI_AGENT: "0" }), over({ CURSOR_TRACE_ID: "x" }, true)]) {
      expect(d).toMatchObject({ reader: "agent", reason: "override" });
    }
  });

  it("a pipe and a terminal with no markers", () => {
    expect(run({})).toMatchObject({ reader: "pipe", reason: "stdout not a TTY" });
    expect(run({}, true)).toMatchObject({ reader: "terminal", reason: "stdout.isTTY" });
  });
});

describe("AI_AGENT parsing", () => {
  it.each([
    ["claude-code_2-1-332_agent", { id: "claude-code", version: "2.1.332", mode: "agent" }],
    ["claude-code_2-1-332_harness", { id: "claude-code", version: "2.1.332", mode: "harness" }],
    ["codex", { id: "codex" }],
    ["codex_0-172-0_agent", { id: "codex", version: "0.172.0", mode: "agent" }],
    ["github_copilot_vscode_agent", { id: "github-copilot", mode: "agent" }],
    ["opencode_1.4.2", { id: "opencode", version: "1.4.2" }],
    ["pi", { id: "pi" }],
    ["picasso_agent", { id: "picasso", mode: "agent" }],
    ["new-tool_3-0_agent", { id: "new-tool", version: "3.0", mode: "agent" }],
    ["1", { id: "unknown" }],
    ["Claude-Code_2-1_Agent", { id: "claude-code", version: "2.1", mode: "agent" }],
    ["claude code", { id: "unknown" }],
    ["x".repeat(65), { id: "unknown" }],
  ])("%s", (raw, expected) => {
    const d = run({ AI_AGENT: raw });
    expect(d.reader).toBe("agent");
    expect(d.agent).toEqual({ ...expected, raw, strength: "declared" });
  });

  it.each(["0", "false", "NO", " off ", ""])("%j opts out", (raw) => {
    expect(run({ AI_AGENT: raw, CLAUDECODE: "1" }, true).reader).toBe("terminal");
  });
});

describe("ciName", () => {
  it.each([
    [{ GITHUB_ACTIONS: "true" }, "github-actions"],
    [{ GITLAB_CI: "true" }, "gitlab"],
    [{ CIRCLECI: "true" }, "circleci"],
    [{ TRAVIS: "true" }, "travis"],
    [{ BUILDKITE: "true" }, "buildkite"],
    [{ TF_BUILD: "True" }, "azure-pipelines"],
    [{ BITBUCKET_BUILD_NUMBER: "7" }, "bitbucket"],
    [{ JENKINS_URL: "https://ci.example" }, "jenkins"],
    [{ TEAMCITY_VERSION: "2025.1" }, "teamcity"],
    [{ DRONE: "true" }, "drone"],
    [{ CI: "woodpecker" }, "woodpecker"],
    [{ APPVEYOR: "True" }, "appveyor"],
    [{ VERCEL: "1" }, "vercel"],
    [{ NETLIFY: "true" }, "netlify"],
    [{ CF_PAGES: "1" }, "cloudflare-pages"],
    [{ CI: "true" }, "generic"],
    [{ CI: "0", GITHUB_ACTIONS: "true" }, undefined],
    [{ CI: "false" }, undefined],
    [{ CODEX_CI: "1" }, undefined],
    [{}, undefined],
  ] as const)("%j → %s", (env, name) => {
    expect(ciName(env)).toBe(name);
  });
});

describe("call time", () => {
  const saved = { ...process.env };
  afterEach(() => {
    for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key];
    Object.assign(process.env, saved);
  });

  it("reads process.env on each call", () => {
    for (const key of Object.keys(process.env)) delete process.env[key];
    process.env.CODEX_THREAD_ID = "first";
    const first = detect({ stdout: { isTTY: false } });
    delete process.env.CODEX_THREAD_ID;
    process.env.GEMINI_CLI = "1";
    const second = detect({ stdout: { isTTY: false } });
    expect(first.agent?.id).toBe("codex");
    expect(second.agent?.id).toBe("gemini-cli");
  });
});
