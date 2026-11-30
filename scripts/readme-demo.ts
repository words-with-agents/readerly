// Writes assets/readme-demo.svg, the README's picture of one command read by a person and by an agent:
// `node scripts/readme-demo.ts`. It runs test/golden/check.ts for both readers, so the picture shows real output,
// and test/readme-demo.test.ts fails when the file falls behind.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { pathToFileURL } from "node:url";
import type { Env, Io } from "../src/types.ts";
import { check } from "../test/golden/check.ts";

export const demoPath: string = join(import.meta.dirname, "..", "assets", "readme-demo.svg");

// DESIGN.md's dark terminal colors: colored samples sit on the dark paper.
const color = {
  paper: "#111315",
  ink: "#ecebe7",
  muted: "#a5a49f",
  dim: "#73767b",
  red: "#f2685f",
  yellow: "#e3b341",
  green: "#4ec27a",
  cyan: "#4cc9d3",
};
const sgrColor: Record<number, string> = {
  31: color.red,
  32: color.green,
  33: color.yellow,
  36: color.cyan,
};

/** Runs the golden `acme check` and returns what the reader's screen shows, escapes included. */
async function screen(env: Env, tty: boolean): Promise<string> {
  let shown = "";
  const stdin = Object.assign(new PassThrough(), { isTTY: tty });
  const sink = (name: "stdout" | "stderr") => ({
    isTTY: tty,
    columns: 120,
    write(chunk: string) {
      shown += chunk;
      // The person declines the fixes; their typed answer echoes after the prompt.
      if (name === "stderr" && chunk.startsWith("? ")) {
        shown += "n\n";
        setImmediate(() => stdin.write("n\n"));
      }
      return true;
    },
  });
  const io: Io = { env, stdout: sink("stdout"), stderr: sink("stderr"), stdin, now: () => 0 };
  await check([], io);
  return shown;
}

/** Escapes text for SVG. Spaces become no-break spaces: renderers collapse runs of plain ones, and the
 * output's columns depend on them. */
const escape = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll(" ", "&#160;");

interface Style {
  bold: boolean;
  dim: boolean;
  fg?: string;
}

/** One line of SGR-styled text as SVG tspans. `style` carries over to the next line. */
function spans(line: string, style: Style): string {
  let svg = "";
  // oxlint-disable-next-line no-control-regex -- matching ESC is the point: it splits out the SGR codes.
  for (const [i, part] of line.split(/\u001b\[([\d;]*)m/).entries()) {
    if (i % 2 === 1) {
      for (const code of part.split(";").map(Number)) {
        if (code === 0) Object.assign(style, { bold: false, dim: false, fg: undefined });
        else if (code === 1) style.bold = true;
        else if (code === 2) style.dim = true;
        else if (code === 22) Object.assign(style, { bold: false, dim: false });
        else if (code === 39) style.fg = undefined;
        else if (sgrColor[code]) style.fg = sgrColor[code];
      }
    } else if (part) {
      const fill = style.dim ? color.dim : style.fg;
      const attrs = `${fill ? ` fill="${fill}"` : ""}${style.bold ? ` font-weight="700"` : ""}`;
      svg += attrs ? `<tspan${attrs}>${escape(part)}</tspan>` : escape(part);
    }
  }
  return svg;
}

const width = 940;
const pad = 20;
const lineHeight = 20;
const mono = `ui-monospace, 'SF Mono', Menlo, 'Cascadia Code', 'DejaVu Sans Mono', monospace`;
const sans = `ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif`;

/** A dark card: the reader's name, then `$ acme check` and what that reader sees. */
function card(y: number, reader: string, output: string): { svg: string; height: number } {
  const lines = output.replace(/\n$/, "").split("\n");
  const height = pad + 18 + 14 + lineHeight * (lines.length + 1) + pad - 6;
  const style: Style = { bold: false, dim: false };
  let text = `<text x="${pad}" y="${y + pad + 12}" font-family="${sans}" font-size="13" fill="${color.muted}">${escape(reader)}</text>`;
  let baseline = y + pad + 18 + 14 + 14;
  text += `<text x="${pad}" y="${baseline}"><tspan fill="${color.dim}">$</tspan> acme check</text>`;
  for (const line of lines) {
    baseline += lineHeight;
    text += `<text x="${pad}" y="${baseline}">${spans(line, style)}</text>`;
  }
  const svg = `<rect y="${y}" width="${width}" height="${height}" rx="10" fill="${color.paper}"/>${text}`;
  return { svg, height };
}

export async function demoSvg(): Promise<string> {
  const person = card(
    0,
    "A person at a terminal",
    await screen({ TERM: "xterm-256color", FORCE_COLOR: "1" }, true),
  );
  const agent = card(
    person.height + 16,
    "A coding agent (AI_AGENT=claude-code)",
    await screen({ AI_AGENT: "claude-code" }, false),
  );
  const height = person.height + 16 + agent.height;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img">` +
    `<title>acme check, as a person at a terminal and a coding agent see it</title>` +
    `<g font-family="${mono}" font-size="13" fill="${color.ink}">${person.svg}${agent.svg}</g>` +
    `</svg>\n`
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  writeFileSync(demoPath, await demoSvg());
}
