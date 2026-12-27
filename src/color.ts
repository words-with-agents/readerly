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

type CachedCodes = readonly [open: string, close: string, replacement: string];

const sgr = (code: number | string) => `\u001B[${code}m`;
const CLOSE_FG = sgr(39);
const HEX = /^#(?:[\da-f]{3}|[\da-f]{6})$/i;
const HEX_CACHE_LIMIT = 256;
const styleCache = new Map<string, CachedCodes>();
const hexCache = new Map<string, CachedCodes>();

function codes(format: StyleFormat): CachedCodes {
  if (format.charCodeAt(0) === 35) {
    const cached = hexCache.get(format);
    if (cached) return cached;
    if (!HEX.test(format)) throw new TypeError(`Invalid hex color: ${format}`);
    const n = Number.parseInt(format.slice(1), 16);
    const r = format.length === 4 ? ((n >> 8) & 0xf) * 17 : (n >> 16) & 0xff;
    const g = format.length === 4 ? ((n >> 4) & 0xf) * 17 : (n >> 8) & 0xff;
    const b = format.length === 4 ? (n & 0xf) * 17 : n & 0xff;
    const open = `\u001B[38;2;${r};${g};${b}m`;
    const entry: CachedCodes = [open, CLOSE_FG, open];
    if (hexCache.size >= HEX_CACHE_LIMIT) {
      const oldest = hexCache.keys().next().value;
      if (oldest !== undefined) hexCache.delete(oldest);
    }
    hexCache.set(format, entry);
    return entry;
  }
  const cached = styleCache.get(format);
  if (cached) return cached;
  const pair = Object.hasOwn(STYLE_CODES, format) ? STYLE_CODES[format] : undefined;
  if (!pair) throw new TypeError(`Unknown style: ${format}`);
  const open = sgr(pair[0]);
  const close = sgr(pair[1]);
  // Bold and dim share their close code, so an inner close must reopen the outer style.
  const entry: CachedCodes = [open, close, pair[1] === 22 ? close + open : open];
  styleCache.set(format, entry);
  return entry;
}

// Like styleText, an inner close code reopens the outer style, unless nothing follows it.
function reopen(text: string, close: string, replacement: string): string {
  const index = text.indexOf(close);
  if (index === -1 || index === text.length - close.length) return text;
  return text.endsWith(close)
    ? text.slice(0, -close.length).replaceAll(close, replacement) + close
    : text.replaceAll(close, replacement);
}

const plain: Style = (_format, text) => text;

// Same bytes as Node 24.21's `styleText(format, text, { validateStream: false })`, nested styles included.
const styled: Style = (format, text) => {
  if (typeof format === "string") {
    // `none` is a styleText name Node's types leave out.
    const key: string = format;
    if (key === "none") return text;
    const [start, end, replacement] = codes(format);
    return start + reopen(text, end, replacement) + end;
  }
  let open = "";
  let close = "";
  let body = text;
  for (const name of format) {
    const key: string = name;
    if (key === "none") continue;
    const [start, end, replacement] = codes(name);
    open += start;
    close = end + close;
    body = reopen(body, end, replacement);
  }
  return open + body + close;
};

/** Emits ANSI escapes when enabled, and returns text unchanged when not. */
export function createStyle(enabled: boolean): Style {
  return enabled ? styled : plain;
}
