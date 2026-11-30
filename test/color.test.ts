import { describe, expect, expectTypeOf, it } from "vite-plus/test";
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

describe("createStyle against styleText", () => {
  const style = createStyle(true);
  // Node's own types list fewer names than styleText accepts, so the reference call is cast.
  const node = (format: StyleFormat | readonly StyleFormat[], text: string) =>
    styleText(format as Parameters<typeof styleText>[0], text, { validateStream: false });

  it("takes every format the installed @types/node lists for styleText", () => {
    expectTypeOf<Parameters<typeof styleText>[0]>().toExtend<
      StyleFormat | readonly StyleFormat[]
    >();
  });

  it.each([...Object.keys(STYLE_CODES), "none"] as StyleFormat[])(
    "writes the same bytes for %s, nested in itself",
    (format) => {
      const text = `a${node(format, "b")}c`;
      expect(style(format, text)).toBe(node(format, text));
    },
  );

  it("writes the same bytes for lists, hex colors and mixed nesting", () => {
    const text = `a${node("red", "b")}${node("bold", "x")}${node("dim", "y")}c`;
    for (const format of [
      ["bold", "red"],
      ["dim", "bgBlue", "underline"],
      ["bold", "none", "#f80"],
      "#f80",
      "#00ff88",
    ] as const)
      expect(style(format, text)).toBe(node(format, text));
  });
});
