import { Diagnostic, defineDiagnostics } from "nostics";
import { describe, expect, it } from "vite-plus/test";
import { fromNostics, nosticsReporter } from "../src/nostics.ts";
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
