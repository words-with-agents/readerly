import { describe, expect, it } from "vite-plus/test";
import { readerFlags } from "../src/profile.ts";
import type { ReaderFlags } from "../src/types.ts";

const none: ReaderFlags = {
  json: false,
  full: false,
  noInput: false,
  yes: false,
  verbose: false,
  quiet: false,
  rest: [],
};

describe("readerFlags", () => {
  it.each<[string[], Partial<ReaderFlags>]>([
    [[], {}],
    [["--format", "json"], { format: "json" }],
    [["--format=jsonl"], { format: "jsonl" }],
    [["--format"], { format: "" }],
    [["--format", "--json"], { format: "", json: true }],
    [["--format="], { format: "" }],
    [["--json"], { json: true }],
    [["--full"], { full: true }],
    [["--max-chars", "500"], { maxChars: "500" }],
    [["--max-chars=500"], { maxChars: "500" }],
    [["--max-chars", "abc"], { maxChars: "abc" }],
    [["--color"], { color: true }],
    [["--no-color"], { color: false }],
    [["--color", "--no-color"], { color: false }],
    [["--no-color", "--color"], { color: true }],
    [["--no-input"], { noInput: true }],
    [["--non-interactive"], { noInput: true }],
    [["--yes"], { yes: true }],
    [["-y"], { yes: true }],
    [["--verbose"], { verbose: true }],
    [["--quiet"], { quiet: true }],
    [["--quiet", "--verbose"], { verbose: true }],
    [["--verbose", "--quiet"], { quiet: true }],
    [["--input", '{"name":"x"}'], { input: '{"name":"x"}' }],
    [["--input=@file.json"], { input: "@file.json" }],
    [["--input", "@-"], { input: "@-" }],
    [["-v"], { rest: ["-v"] }],
    [["-q"], { rest: ["-q"] }],
    [["--jsonx", "--format-x"], { rest: ["--jsonx", "--format-x"] }],
    [
      ["check", "--json", "src", "--fix", "--max-chars", "10"],
      { json: true, maxChars: "10", rest: ["check", "src", "--fix"] },
    ],
    [
      ["lint", "--yes", "--", "--json", "--format", "x"],
      { yes: true, rest: ["lint", "--", "--json", "--format", "x"] },
    ],
  ])("%j", (argv, expected) => {
    expect(readerFlags(argv)).toEqual({ ...none, ...expected });
  });

  it("never throws and leaves its input alone", () => {
    const argv = Object.freeze(["--max-chars", "--format=", "--input"]);
    expect(() => readerFlags(argv)).not.toThrow();
    expect(argv).toEqual(["--max-chars", "--format=", "--input"]);
  });
});
