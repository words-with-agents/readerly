import { stripVTControlCharacters } from "node:util";
import { Diagnostic, defineDiagnostics } from "nostics";
import { describe, expect, it } from "vite-plus/test";
import { createStyle } from "../src/color.ts";
import { detect } from "../src/detect.ts";
import { fromNostics, nosticsFormatter, nosticsReporter } from "../src/nostics.ts";
import type { DiagnosticRecord } from "../src/types.ts";

const collect = () => {
  const records: DiagnosticRecord[] = [];
  return { records, sink: { diagnostic: (d: DiagnosticRecord) => void records.push(d) } };
};

describe("nosticsReporter", () => {
  it("turns a reported nostics diagnostic into a record", () => {
    const { records, sink } = collect();
    const diagnostics = defineDiagnostics({
      docsBase: "https://example.com/errors",
      codes: {
        ACME_E001: {
          why: (p: { name: string }) => `module "${p.name}" failed to load`,
          fix: (p: { name: string }) => `run "npm install ${p.name}"`,
          data: (p: { name: string }) => ({ module: p.name }),
        },
      },
      reporters: [nosticsReporter(sink)],
    });

    diagnostics.ACME_E001({ name: "left-pad", sources: ["src/app.ts:12:3"] }, { method: "error" });

    expect(records).toEqual([
      {
        severity: "error",
        code: "ACME_E001",
        message: 'module "left-pad" failed to load',
        fix: 'run "npm install left-pad"',
        docs: "https://example.com/errors/acme_e001",
        file: "src/app.ts",
        line: 12,
        column: 3,
        sources: ["src/app.ts:12:3"],
        data: { module: "left-pad" },
      },
    ]);
  });

  it.each([
    [undefined, "warn"],
    ["warn", "warn"],
    ["error", "error"],
    ["log", "info"],
  ] as const)("maps method %s to severity %s", (method, severity) => {
    const { records, sink } = collect();
    const diagnostics = defineDiagnostics({
      codes: { ACME_W001: { why: "deprecated option" } },
      reporters: [nosticsReporter(sink)],
    });
    diagnostics.ACME_W001(undefined, method === undefined ? undefined : { method });
    expect(records).toEqual([{ severity, code: "ACME_W001", message: "deprecated option" }]);
  });
});

describe("fromNostics", () => {
  const minimal = new Diagnostic({ code: "ACME_E002", why: "config not found" });

  it("keeps code and message, and nothing else, from a minimal diagnostic", () => {
    expect(fromNostics(minimal)).toEqual({
      severity: "warn",
      code: "ACME_E002",
      message: "config not found",
    });
  });

  it("reads the toJSON shape the same as the instance", () => {
    expect(fromNostics(minimal.toJSON(), "error")).toEqual({
      severity: "error",
      code: "ACME_E002",
      message: "config not found",
    });
  });

  it.each([
    [{ fix: "create acme.config.ts" }, { fix: "create acme.config.ts" }],
    [{ docs: "https://example.com/e002" }, { docs: "https://example.com/e002" }],
    [{ data: { tried: ["a", "b"] } }, { data: { tried: ["a", "b"] } }],
    [{ sources: ["acme.config.ts"] }, { file: "acme.config.ts", sources: ["acme.config.ts"] }],
    [{ sources: ["a.ts:4"] }, { file: "a.ts", line: 4, sources: ["a.ts:4"] }],
    [
      { sources: ["C:/a.ts:4:2", "b.ts:1:1"] },
      { file: "C:/a.ts", line: 4, column: 2, sources: ["C:/a.ts:4:2", "b.ts:1:1"] },
    ],
  ])("maps %j", (extra, mapped) => {
    const d = new Diagnostic({ code: "ACME_E002", why: "config not found", ...extra } as never);
    expect(fromNostics(d)).toEqual({
      severity: "warn",
      code: "ACME_E002",
      message: "config not found",
      ...mapped,
    });
  });

  it("keeps a why that differs from the message", () => {
    expect(fromNostics({ code: "X", message: "short", why: "the long reason" })).toEqual({
      severity: "warn",
      code: "X",
      message: "short",
      why: "the long reason",
    });
  });
});

describe("nosticsFormatter", () => {
  const d = new Diagnostic({
    code: "ACME_E001",
    why: "Module `left-pad` failed to load",
    fix: "Run `npm install left-pad`",
    docs: "https://acme.dev/errors/acme_e001",
    sources: ["src/app.ts:12:3"],
  });
  const at = (env: Record<string, string>, isTTY = false) =>
    detect({ env, stdout: { isTTY }, stderr: { isTTY }, stdin: { isTTY } });
  const agent = at({ AI_AGENT: "claude-code" });
  const actions = at({ CI: "true", GITHUB_ACTIONS: "true" });
  const terminal = at({}, true);

  it("gives an agent one unstyled line with no level, even with a style", () => {
    expect(nosticsFormatter(agent, createStyle(true))(d, { method: "error" })).toBe(
      "ACME_E001 src/app.ts:12:3 Module `left-pad` failed to load. fix: Run `npm install left-pad`. docs: https://acme.dev/errors/acme_e001",
    );
  });

  it("keeps why on the agent line when it differs from the message", () => {
    const shape = { code: "X", message: "short", why: "the long reason", fix: "do it" };
    expect(nosticsFormatter(agent)(shape)).toBe("X short. why: the long reason. fix: do it");
  });

  it("keeps docs text on the agent line without surrounding whitespace", () => {
    const format = nosticsFormatter(agent);
    expect(format({ why: "failed", docs: " https://example.com/errors/E1\r\n" })).toBe(
      "failed. docs: https://example.com/errors/E1",
    );
    expect(format({ why: "failed", docs: "https://example.com/errors/E1\nMore info" })).toBe(
      "failed. docs: https://example.com/errors/E1 More info",
    );
  });

  it("gives a terminal the tree with the docs branch and no level", () => {
    expect(nosticsFormatter(terminal)(d)).toBe(
      [
        "ACME_E001  src/app.ts:12:3  Module `left-pad` failed to load",
        "├▶ fix: Run `npm install left-pad`",
        "╰▶ see: https://acme.dev/errors/acme_e001",
      ].join("\n"),
    );
  });

  it("styles the tree when given a style", () => {
    const styled = nosticsFormatter(terminal, createStyle(true))(d);
    expect(styled).toContain("\u001B[");
    expect(stripVTControlCharacters(styled)).toBe(nosticsFormatter(terminal)(d));
  });

  it.each([
    [undefined, "\n::warning "],
    ["warn", "\n::warning "],
    ["error", "\n::error "],
  ] as const)("adds a GitHub annotation in Actions for method %s", (method, command) => {
    const output = nosticsFormatter(actions)(d, method === undefined ? undefined : { method });
    expect(output).toBe(
      `${nosticsFormatter(terminal)(d)}${command}title=ACME_E001,file=src/app.ts,line=12,col=3::Module \`left-pad\` failed to load%0Ahttps://acme.dev/errors/acme_e001`,
    );
  });

  it("adds no annotation for method log, or in CI outside GitHub Actions", () => {
    const tree = nosticsFormatter(terminal)(d);
    expect(nosticsFormatter(actions)(d, { method: "log" })).toBe(tree);
    expect(nosticsFormatter(at({ CI: "true", GITLAB_CI: "true" }))(d, { method: "error" })).toBe(
      tree,
    );
  });

  it("drops trailing line breaks before returning the tree or adding an annotation", () => {
    const multiline = { why: "failed", fix: "Run setup\r\nThen retry\n\n" };
    const tree = "failed\n╰▶ fix: Run setup\r\nThen retry";
    expect(nosticsFormatter(terminal)(multiline)).toBe(tree);
    expect(nosticsFormatter(actions)(multiline, { method: "log" })).toBe(tree);
    expect(nosticsFormatter(actions)(multiline)).toBe(`${tree}\n::warning::failed`);
  });

  it("drops trailing line breaks in a styled headline before the ANSI reset", () => {
    const format = nosticsFormatter(terminal, createStyle(true));
    expect(format({ why: "failed\r\n" })).toBe(format({ why: "failed" }));
  });

  it("omits the parts a diagnostic lacks", () => {
    const bare = { code: "ACME_W001", why: "deprecated option" };
    expect(nosticsFormatter(agent)(bare)).toBe("ACME_W001 deprecated option");
    expect(nosticsFormatter(terminal)(bare)).toBe("ACME_W001  deprecated option");
    expect(nosticsFormatter(agent)({ why: "no code" })).toBe("no code");
  });
});
