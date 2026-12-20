import { expect, test } from "vite-plus/test";
import { githubAnnotations } from "../src/github.ts";
import type { DiagnosticRecord, Severity } from "../src/types.ts";

const docs = "https://vite-doctor.onmax.me/diagnostics/DOC9999";

function finding(severity: Severity, extra: Partial<DiagnosticRecord> = {}): DiagnosticRecord {
  return {
    severity,
    code: "DOC9999",
    message: "Something is off.",
    docs,
    file: "app/src/app.ts",
    ...extra,
  };
}

test("errors and warnings become workflow commands with the file as given", () => {
  const output = githubAnnotations([
    finding("error", { file: "app/src/range.ts", line: 2, column: 7, endLine: 2, endColumn: 13 }),
    finding("error", { message: "A short brief." }),
    finding("warn"),
  ]);
  expect(output.split("\n")).toEqual([
    "::error title=DOC9999,file=app/src/range.ts,line=2,col=7,endLine=2,endColumn=13::Something is off.%0Ahttps://vite-doctor.onmax.me/diagnostics/DOC9999",
    "::error title=DOC9999,file=app/src/app.ts::A short brief.%0Ahttps://vite-doctor.onmax.me/diagnostics/DOC9999",
    "::warning title=DOC9999,file=app/src/app.ts::Something is off.%0Ahttps://vite-doctor.onmax.me/diagnostics/DOC9999",
    "",
  ]);
});

test.each([
  {
    name: "multiline",
    range: { line: 1, column: 2, endLine: 2, endColumn: 3 },
    location: "line=1,endLine=2",
  },
  {
    name: "single line",
    range: { line: 1, column: 2, endLine: 1, endColumn: 6 },
    location: "line=1,col=2,endLine=1,endColumn=6",
  },
  { name: "start only", range: { line: 4, column: 9 }, location: "line=4,col=9" },
])("annotates only the lines covered by the range ($name)", ({ range, location }) => {
  const output = githubAnnotations([finding("warn", { file: "app/src/range-end.ts", ...range })]);
  expect(output).toContain(`,file=app/src/range-end.ts,${location}::`);
});

test("omits the title without a code and the docs line without docs", () => {
  expect(githubAnnotations([finding("warn", { code: undefined, docs: undefined })])).toBe(
    "::warning file=app/src/app.ts::Something is off.\n",
  );
});

test("escapes data and property values", () => {
  const output = githubAnnotations([
    finding("warn", { file: "app/src/a,b:c%.ts", message: "100% sure\r\nnext: line, end" }),
  ]);
  expect(output).toContain("file=app/src/a%2Cb%3Ac%25.ts::100%25 sure%0D%0Anext: line, end%0A");
});

test("caps each kind at 10 in input order and skips info", () => {
  const list = [
    ...Array.from({ length: 12 }, (_, line) => finding("error", { line: line + 1, column: 1 })),
    finding("info"),
    ...Array.from({ length: 12 }, (_, line) => finding("warn", { line: line + 1, column: 1 })),
  ];
  const lines = githubAnnotations(list).trimEnd().split("\n");
  expect(lines.filter((line) => line.startsWith("::error "))).toHaveLength(10);
  expect(lines.filter((line) => line.startsWith("::warning "))).toHaveLength(10);
  expect(lines).toHaveLength(20);
  expect(lines[0]).toContain("line=1,");
  expect(lines[9]).toContain("line=10,");
  expect(lines[10]).toMatch(/^::warning .*line=1,/);
});

test("keeps input order across kinds and takes another cap", () => {
  const list = [finding("warn", { line: 1 }), finding("error", { line: 2 }), finding("warn")];
  expect(githubAnnotations(list, 1).trimEnd().split("\n")).toEqual([
    expect.stringMatching(/^::warning .*line=1::/),
    expect.stringMatching(/^::error .*line=2::/),
  ]);
  expect(githubAnnotations(list, 0)).toBe("");
});

test("records without a file become file-less commands that count toward the cap", () => {
  expect(
    githubAnnotations([
      finding("error", { file: undefined, message: "Config is invalid.", docs: undefined }),
      finding("warn", {
        file: "",
        code: undefined,
        message: "Deprecated option.",
        docs: undefined,
      }),
      finding("warn", { file: undefined, message: "Line one\nline 100%", docs: undefined }),
    ]).split("\n"),
  ).toEqual([
    "::error title=DOC9999::Config is invalid.",
    "::warning::Deprecated option.",
    "::warning title=DOC9999::Line one%0Aline 100%25",
    "",
  ]);
  const many = Array.from({ length: 12 }, () => finding("warn", { file: undefined }));
  expect(githubAnnotations(many).trimEnd().split("\n")).toHaveLength(10);
});

test("a record without a file drops its line and column", () => {
  expect(
    githubAnnotations([
      finding("warn", { file: undefined, docs: undefined, line: 2, column: 3, endLine: 2 }),
    ]),
  ).toBe("::warning title=DOC9999::Something is off.\n");
});

test("stops reading diagnostics once both annotation limits are full", () => {
  const records = [finding("warn"), finding("warn"), finding("info"), finding("error")];
  const extra: DiagnosticRecord = {
    message: "extra",
    get severity(): Severity {
      throw new Error("read past the last annotation");
    },
  };
  expect(githubAnnotations([...records, extra], 1)).toBe(
    githubAnnotations([finding("warn"), finding("error")]),
  );
});
