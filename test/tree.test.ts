import { styleText } from "node:util";
import { expect, test } from "vite-plus/test";
import { createStyle } from "../src/color.ts";
import { tree } from "../src/tree.ts";

// Each expected string is one block of glosslint's `test/cli/check.test.ts` golden.

test("a fix and a term", () => {
  expect(
    tree(`[GLOSSLINT_TERM] "re-charge point" in docs/notes.txt:2:24`, [
      ["fix", `Change to "recharge point": "Old receipts still say recharge point."`],
      ["term", "Recharge point"],
    ]),
  ).toBe(`[GLOSSLINT_TERM] "re-charge point" in docs/notes.txt:2:24
├▶ fix: Change to "recharge point": "Old receipts still say recharge point."
╰▶ term: Recharge point`);
});

test("why, fix, term and see", () => {
  expect(
    tree(`[GLOSSLINT_AVOID] "rack" in docs/riding.md:7:51`, [
      ["why", "Racks are unpowered."],
      ["fix", `Use "dock": "Unlock a bike at any station. Return it to a free dock when you"`],
      ["term", "Dock, a powered stand where one bike is locked."],
      ["see", "https://example.com/docs/docks"],
    ]),
  ).toBe(`[GLOSSLINT_AVOID] "rack" in docs/riding.md:7:51
├▶ why: Racks are unpowered.
├▶ fix: Use "dock": "Unlock a bike at any station. Return it to a free dock when you"
├▶ term: Dock, a powered stand where one bike is locked.
╰▶ see: https://example.com/docs/docks`);
});

test("with a style, the headline and labels are bold and the glyphs dim", () => {
  const paint = (format: "bold" | "dim", text: string) =>
    styleText(format, text, { validateStream: false });
  expect(
    tree(
      "headline",
      [
        ["why", "a"],
        ["fix", "b"],
      ],
      createStyle(true),
    ),
  ).toBe(
    [
      paint("bold", "headline"),
      `${paint("dim", "├▶")} ${paint("bold", "why:")} a`,
      `${paint("dim", "╰▶")} ${paint("bold", "fix:")} b`,
    ].join("\n"),
  );
});
