import { describe, expect, it } from "vite-plus/test";
import { styleText } from "node:util";
import { colorEnabled, createStyle } from "../src/color.ts";
import { STYLE_CODES } from "../src/sgr.ts";
import type { Env, StyleFormat } from "../src/types.ts";

const flags = [undefined, true, false] as const;
const forceColors = [undefined, "", "0", "false", "1"] as const;
const noColors = [undefined, "", "1"] as const;
const ttys = [false, true] as const;
const terms = [undefined, "xterm-256color", "dumb"] as const;

function expected(
  flag: boolean | undefined,
  force: string | undefined,
  noColor: string | undefined,
  isTTY: boolean,
  term: string | undefined,
): boolean {
  if (flag !== undefined) return flag;
  if (force === "0" || force === "false") return false;
  if (force !== undefined) return true;
  if (noColor) return false;
  return isTTY && term !== "dumb";
}

const cases = flags.flatMap((flag) =>
  forceColors.flatMap((force) =>
    noColors.flatMap((noColor) =>
      ttys.flatMap((isTTY) =>
        terms.map((term) => ({
          flag,
          env: { FORCE_COLOR: force, NO_COLOR: noColor, TERM: term } satisfies Env,
          isTTY,
          want: expected(flag, force, noColor, isTTY, term),
        })),
      ),
    ),
  ),
);

describe("colorEnabled", () => {
  it.each(cases)("flag=$flag env=$env tty=$isTTY → $want", ({ flag, env, isTTY, want }) => {
    expect(colorEnabled({ flag, env, isTTY })).toBe(want);
  });

  it.each([
    ["2", true],
    ["3", true],
    ["true", true],
    ["TRUE", true],
    ["yes", true],
    ["4", true],
  ])("treats FORCE_COLOR=%s as on unless it is 0 or false", (value, want) => {
    expect(colorEnabled({ env: { FORCE_COLOR: value, NO_COLOR: "1" }, isTTY: false })).toBe(want);
  });

  it("covers the whole matrix", () => {
    expect(cases).toHaveLength(3 * 5 * 3 * 2 * 3);
  });
});

describe("createStyle", () => {
  it("emits escapes when enabled, whatever stream or env", () => {
    const style = createStyle(true);
    expect(style("red", "x")).toBe("\u001b[31mx\u001b[39m");
    expect(style(["bold", "green"], "ok")).toBe("\u001b[1m\u001b[32mok\u001b[39m\u001b[22m");
  });

  it("returns text unchanged when disabled", () => {
    const style = createStyle(false);
    expect(style("red", "x")).toBe("x");
    expect(style(["bold", "green"], "ok")).toBe("ok");
  });
});

describe("createStyle nesting", () => {
  const style = createStyle(true);

  it("reopens the outer style after an inner close, unless nothing follows it", () => {
    expect(style("red", "a\u001b[34mb\u001b[39mc")).toBe(
      "\u001b[31ma\u001b[34mb\u001b[31mc\u001b[39m",
    );
    expect(style("red", "\u001b[34mb\u001b[39m")).toBe("\u001b[31m\u001b[34mb\u001b[39m\u001b[39m");
    expect(style("bold", "a\u001b[2mb\u001b[22mc")).toBe(
      "\u001b[1ma\u001b[2mb\u001b[22m\u001b[1mc\u001b[22m",
    );
  });

  it("writes hex colors as 24-bit escapes", () => {
    expect(style("#f80", "x")).toBe("\u001b[38;2;255;136;0mx\u001b[39m");
    expect(style("#00ff88", "x")).toBe("\u001b[38;2;0;255;136mx\u001b[39m");
    expect(style("#F80", "a\u001b[34mb\u001b[39mc")).toBe(
      "\u001b[38;2;255;136;0ma\u001b[34mb\u001b[38;2;255;136;0mc\u001b[39m",
    );
  });

  it("caches styles across repeated calls, evicts past 256 hex entries, and rejects invalid inputs", () => {
    for (let i = 0; i < 300; i++) {
      const hex = `#${i.toString(16).padStart(6, "0")}` as StyleFormat;
      const r = (i >> 16) & 0xff;
      const g = (i >> 8) & 0xff;
      const b = i & 0xff;
      expect(style(hex, "v")).toBe(`\u001b[38;2;${r};${g};${b}mv\u001b[39m`);
    }
    expect(style("red", "a\u001b[34mb\u001b[39m\u001b[34mc\u001b[39m")).toBe(
      "\u001b[31ma\u001b[34mb\u001b[31m\u001b[34mc\u001b[39m\u001b[39m",
    );
    expect(style("none" as StyleFormat, "plain")).toBe("plain");
    expect(() => style("#12345" as StyleFormat, "x")).toThrow(TypeError);
    expect(() => style("toString" as StyleFormat, "x")).toThrow(TypeError);
  });
});

// Node 22, 24.0 and 26.0 write nested styles differently or reject hex colors, so the reference is 24.21.
const [major = 0, minor = 0] = process.versions.node.split(".").map(Number);
describe.runIf(major === 24 && minor >= 21)("createStyle against styleText", () => {
  const style = createStyle(true);
  // Node's own types list fewer names than styleText accepts, so formats are cast.
  const node = (format: StyleFormat | readonly StyleFormat[], text: string) =>
    styleText(format, text, { validateStream: false });
  const formats = [...Object.keys(STYLE_CODES), "none"] as StyleFormat[];

  it.each(formats)("writes the same bytes for %s, nested in itself", (format) => {
    for (const text of [`a${node(format, "b")}c`, `a${node(format, "b")}`]) {
      expect(style(format, text)).toBe(node(format, text));
    }
  });

  it("writes the same bytes for lists, hex colors and mixed nesting", () => {
    const text = `a${node("red", "b")}${node("bold", "x")}${node("dim", "y")}`;
    for (const format of [
      ["bold", "red"],
      ["dim", "bgBlue", "underline"],
      ["bold", "none", "#f80"],
      "#f80",
      "#00ff88",
    ] as (StyleFormat | StyleFormat[])[]) {
      expect(style(format, text)).toBe(node(format, text));
      expect(style(format, `${text}c`)).toBe(node(format, `${text}c`));
    }
  });
});
