import { createStyle } from "./color.ts";
import type { Style } from "./types.ts";

/**
 * A headline and its `├▶ label: text` branches, the last one `╰▶`, with no trailing newline.
 * With a style, the headline and labels are bold and the glyphs dim.
 */
export function tree(
  headline: string,
  branches: ReadonlyArray<readonly [label: string, text: string]>,
  style: Style = createStyle(false),
): string {
  const lines = branches.map(([label, text], index) => {
    const glyph = index === branches.length - 1 ? "╰▶" : "├▶";
    return `${style("dim", glyph)} ${style("bold", `${label}:`)} ${text}`;
  });
  return [style("bold", headline), ...lines].join("\n");
}
