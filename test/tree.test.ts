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

test("a fix into a different casing", () => {
  expect(
    tree(`[GLOSSLINT_TERM] "e-bike" in docs/riding.md:8:27`, [
      ["fix", `Change to "eBike": "finish, and check out our eBike fleet."`],
      ["term", "eBike, a bike with an electric motor."],
    ]),
  ).toBe(`[GLOSSLINT_TERM] "e-bike" in docs/riding.md:8:27
├▶ fix: Change to "eBike": "finish, and check out our eBike fleet."
╰▶ term: eBike, a bike with an electric motor.`);
});

test("a case fix", () => {
  expect(
    tree(`[GLOSSLINT_CASE] "Day Pass" in docs/riding.md:19:9`, [
      ["fix", `Change to "day pass": "- Buy a day pass at the kiosk."`],
      ["term", "Day Pass, unlimited rides for one calendar day."],
    ]),
  ).toBe(`[GLOSSLINT_CASE] "Day Pass" in docs/riding.md:19:9
├▶ fix: Change to "day pass": "- Buy a day pass at the kiosk."
╰▶ term: Day Pass, unlimited rides for one calendar day.`);
});

test("why, fix and term", () => {
  expect(
    tree(`[GLOSSLINT_AVOID] "hub" in docs/stations.mdx:3:14`, [
      ["why", "Riders confuse it with the depot."],
      ["fix", `Use "station": "## Finding a station"`],
      ["term", "Station, a group of docks at one address."],
    ]),
  ).toBe(`[GLOSSLINT_AVOID] "hub" in docs/stations.mdx:3:14
├▶ why: Riders confuse it with the depot.
├▶ fix: Use "station": "## Finding a station"
╰▶ term: Station, a group of docks at one address.`);
});

test("a headline without branches is the headline alone", () => {
  expect(tree("No findings.", [])).toBe("No findings.");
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
