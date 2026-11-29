import { styleText } from "node:util";
import type { Env, Style } from "./types.ts";

export interface ColorInput {
  flag?: boolean;
  env: Env;
  isTTY: boolean;
}

/** The values Node's `getColorDepth` reads as color; any other set value turns color off. */
const forceOn = new Set(["", "1", "2", "3", "true"]);

/** The color decision and the signal that made it. */
export function colorDecision(input: ColorInput): { enabled: boolean; why: string } {
  const { flag, env, isTTY } = input;
  if (flag !== undefined) return { enabled: flag, why: flag ? "--color" : "--no-color" };
  const force = env.FORCE_COLOR;
  if (force !== undefined) return { enabled: forceOn.has(force), why: `FORCE_COLOR=${force}` };
  if (env.NO_COLOR) return { enabled: false, why: "NO_COLOR" };
  if (!isTTY) return { enabled: false, why: "stdout is not a TTY" };
  if (env.TERM === "dumb") return { enabled: false, why: "TERM=dumb" };
  return { enabled: true, why: "stdout is a TTY" };
}

/** `--color`/`--no-color`, then `FORCE_COLOR`, then `NO_COLOR`, then a TTY whose `TERM` is not `dumb`. */
export function colorEnabled(input: ColorInput): boolean {
  return colorDecision(input).enabled;
}

const plain: Style = (_format, text) => text;

const styled: Style = (format, text) =>
  styleText(typeof format === "string" ? format : [...format], text, { validateStream: false });

/** A `styleText` wrapper that always emits escapes when enabled, and returns text unchanged when not. */
export function createStyle(enabled: boolean): Style {
  return enabled ? styled : plain;
}
