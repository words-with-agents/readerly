import { STYLE_CODES } from "./sgr.ts";
import type { Env, Style, StyleFormat } from "./types.ts";

export interface ColorInput {
  flag?: boolean;
  env: Env;
  isTTY: boolean;
}

/** The color decision and the signal that made it. */
export function colorDecision(input: ColorInput): { enabled: boolean; why: string } {
  const { flag, env, isTTY } = input;
  if (flag !== undefined) return { enabled: flag, why: flag ? "--color" : "--no-color" };
  const force = env.FORCE_COLOR;
  if (force !== undefined)
    return { enabled: force !== "0" && force !== "false", why: `FORCE_COLOR=${force}` };
  if (env.NO_COLOR) return { enabled: false, why: "NO_COLOR" };
  if (!isTTY) return { enabled: false, why: "stdout is not a TTY" };
  if (env.TERM === "dumb") return { enabled: false, why: "TERM=dumb" };
  return { enabled: true, why: "stdout is a TTY" };
}

/** `--color`/`--no-color`, then `FORCE_COLOR`, then `NO_COLOR`, then a TTY whose `TERM` is not `dumb`. */
export function colorEnabled(input: ColorInput): boolean {
  return colorDecision(input).enabled;
}

const sgr = (code: number | string) => `\u001B[${code}m`;
const HEX = /^#(?:[\da-f]{3}|[\da-f]{6})$/i;

function codes(format: StyleFormat): [open: string, close: string, keepClose: boolean] {
  if (format.startsWith("#")) {
    if (!HEX.test(format)) throw new TypeError(`Invalid hex color: ${format}`);
    const hex = format.length === 4 ? format.slice(1).replaceAll(/./g, "$&$&") : format.slice(1);
    const rgb = [0, 2, 4].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
    return [sgr(`38;2;${rgb.join(";")}`), sgr(39), false];
  }
  const pair = Object.hasOwn(STYLE_CODES, format) ? STYLE_CODES[format] : undefined;
  if (!pair) throw new TypeError(`Unknown style: ${format}`);
  // Bold and dim share their close code, so an inner close must reopen the outer style.
  return [sgr(pair[0]), sgr(pair[1]), pair[1] === 22];
}

// Like styleText, an inner close code reopens the outer style, unless nothing follows it.
function reopen(text: string, close: string, replacement: string): string {
  return text.endsWith(close)
    ? text.slice(0, -close.length).replaceAll(close, replacement) + close
    : text.replaceAll(close, replacement);
}

const plain: Style = (_format, text) => text;

// Same bytes as Node 24.21's `styleText(format, text, { validateStream: false })`, nested styles included.
const styled: Style = (format, text) => {
  let open = "";
  let close = "";
  let body = text;
  for (const name of typeof format === "string" ? [format] : format) {
    // `none` is a styleText name Node's types leave out.
    const key: string = name;
    if (key === "none") continue;
    const [start, end, keepClose] = codes(name);
    open += start;
    close = end + close;
    body = reopen(body, end, keepClose ? end + start : start);
  }
  return open + body + close;
};

/** Emits ANSI escapes when enabled, and returns text unchanged when not. */
export function createStyle(enabled: boolean): Style {
  return enabled ? styled : plain;
}
