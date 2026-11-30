// Writes the logo files in assets/ from the geometry below: `node scripts/brand.ts`. DESIGN.md explains them.
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const assets = join(import.meta.dirname, "..", "assets");

interface Theme {
  ink: string;
  signal: string;
}
const light: Theme = { ink: "#16181b", signal: "#0e7c86" };
const dark: Theme = { ink: "#ecebe7", signal: "#4cc9d3" };

/** How a drawing is painted: literal colors, or classes a `<style>` fills in. */
interface Paint {
  /** Attributes for a filled ink shape. */
  dot: string;
  /** Attributes for an ink stroke, without its width. */
  line: string;
  /** Attributes for a filled signal shape, without its stroke width. */
  arrow: string;
}
const paint = (t: Theme): Paint => ({
  dot: `fill="${t.ink}"`,
  line: `fill="none" stroke="${t.ink}"`,
  arrow: `fill="${t.signal}" stroke="${t.signal}"`,
});
const classes: Paint = { dot: `class="i"`, line: `class="l" fill="none"`, arrow: `class="s"` };

/** A filled ▶ with softened corners: its base at x, pointing right. */
const arrow = (p: Paint, x: number, y: number, half: number, length: number, round: number) =>
  `<path d="M${x} ${y - half}L${x + length} ${y}L${x} ${y + half}Z" ${p.arrow} stroke-width="${round}" stroke-linejoin="round"/>`;

const line = (p: Paint, d: string, width: number) =>
  `<path d="${d}" ${p.line} stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;

/**
 * The mark on a 32-unit grid: one dot, the result, and the `├▶ ╰▶` block that leaves it.
 * The two branches end at different lengths: each reader gets its own cut of one output.
 */
function mark(p: Paint): string {
  return (
    `<circle cx="8.5" cy="5.4" r="4.2" ${p.dot}/>` +
    line(p, "M8.5 5.4V20.3A5.5 5.5 0 0 0 14 25.8", 3.4) +
    line(p, "M8.5 14H18", 3.4) +
    arrow(p, 18, 14, 4.3, 7.5, 1.4) +
    arrow(p, 14, 25.8, 4.3, 7.5, 1.4)
  );
}

/** The same drawing snapped to a 16-pixel grid for favicons: 2px strokes, the arrows 2px apart. */
function smallMark(p: Paint): string {
  return (
    `<circle cx="3.5" cy="2.6" r="2.1" ${p.dot}/>` +
    line(p, "M3.5 2.6V10A3 3 0 0 0 6.5 13", 2) +
    line(p, "M3.5 6H8.5", 2) +
    arrow(p, 8.5, 6, 2.4, 4.8, 0.5) +
    arrow(p, 6.5, 13, 2.4, 4.8, 0.5)
  );
}

// The wordmark: lowercase monoline letters on one stroke, x-height 14, ascender 20, descender 6, baseline at 0.
const stroke = 3;
const glyphs: Record<string, { width: number; d: string }> = {
  r: { width: 10.5, d: "M1.5 -12.5V-1.5M1.5 -6.5A6 6 0 0 1 7.5 -12.5H9" },
  e: { width: 14, d: "M1.6 -7H12.4A5.5 5.5 0 1 0 10.9 -3.1" },
  a: { width: 14, d: "M12.5 -7A5.5 5.5 0 1 0 12.5 -6.99M12.5 -12.5V-1.5" },
  d: { width: 14, d: "M12.5 -7A5.5 5.5 0 1 0 12.5 -6.99M12.5 -18.5V-1.5" },
  l: { width: 3, d: "M1.5 -18.5V-1.5" },
  y: { width: 14, d: "M1.5 -12.5V-7A5.5 5.5 0 0 0 12.5 -7M12.5 -12.5V0.5A5.5 5.5 0 0 1 7 6H4" },
};
const kerning: Record<string, number> = { re: 2.2, rl: 2.8 };
/** Where the ink of the wordmark ends, round caps included: the top of the `d` and `l`, the tail of the `y`. */
const inkTop = -20;
const inkBottom = 6 + stroke / 2;

function wordmark(): { paths: string; width: number } {
  const word = "readerly";
  let x = 0;
  const paths: string[] = [];
  for (let i = 0; i < word.length; i++) {
    const ch = word.charAt(i);
    const glyph = glyphs[ch];
    if (!glyph) throw new Error(`no glyph for ${ch}`);
    paths.push(`<path transform="translate(${+x.toFixed(2)} 0)" d="${glyph.d}"/>`);
    x += glyph.width;
    const next = word[i + 1];
    if (next) x += kerning[ch + next] ?? 2.6;
  }
  return { paths: paths.join(""), width: x };
}

const svg = (viewBox: string, width: number, height: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${width}" height="${height}" role="img" aria-label="readerly"><title>readerly</title>${body}</svg>\n`;

// The lockup: the mark, a gap of one dot's width, then the wordmark with its x-height on the mark's middle.
const scale = 1.15;
const gap = 8;
function lockup(t: Theme): string {
  const { paths, width } = wordmark();
  const x = 32 + gap - 4;
  const total = +(x + width * scale + 1).toFixed(1);
  const baseline = 16 + 7 * scale;
  // The mark fills the 32-unit grid; the `y` tail hangs below it, so the height leaves room for it.
  const height = +(baseline + inkBottom * scale + 1).toFixed(1);
  const words = `<g transform="translate(${x} ${+baseline.toFixed(2)}) scale(${scale})" fill="none" stroke="${t.ink}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">${paths}</g>`;
  return svg(
    `0 0 ${total} ${height}`,
    Math.round(total * 2),
    Math.round(height * 2),
    mark(paint(t)) + words,
  );
}

function wordmarkOnly(t: Theme): string {
  const { paths, width } = wordmark();
  const w = +(width + 2).toFixed(1);
  const h = inkBottom - inkTop + 2;
  return svg(
    `-1 ${inkTop - 1} ${w} ${h}`,
    Math.round(w * 2),
    Math.round(h * 2),
    `<g fill="none" stroke="${t.ink}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">${paths}</g>`,
  );
}

// The favicon follows the browser's color scheme, since a tab can be light or dark.
const scheme = (t: Theme) =>
  `.i{fill:${t.ink}}.l{stroke:${t.ink}}.s{fill:${t.signal};stroke:${t.signal}}`;
const favicon = svg(
  "0 0 16 16",
  16,
  16,
  `<style>${scheme(light)}@media (prefers-color-scheme:dark){${scheme(dark)}}</style>${smallMark(classes)}`,
);

const files: Record<string, string> = {
  "logo-mark.svg": svg("0 0 32 32", 128, 128, mark(paint(light))),
  "logo-mark-dark.svg": svg("0 0 32 32", 128, 128, mark(paint(dark))),
  "logo-mark-small.svg": svg("0 0 16 16", 16, 16, smallMark(paint(light))),
  "logo-mark-small-dark.svg": svg("0 0 16 16", 16, 16, smallMark(paint(dark))),
  "logo-mark-mono.svg": svg("0 0 32 32", 128, 128, mark(paint({ ink: "#000", signal: "#000" }))),
  "logo.svg": lockup(light),
  "logo-dark.svg": lockup(dark),
  "wordmark.svg": wordmarkOnly(light),
  "wordmark-dark.svg": wordmarkOnly(dark),
  "favicon.svg": favicon,
};
for (const [name, content] of Object.entries(files)) writeFileSync(join(assets, name), content);
console.log(`wrote ${Object.keys(files).length} files to assets/`);
