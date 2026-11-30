import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vite-plus/test";

const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8").replaceAll("\r\n", "\n");

/** The `text` block under a bold reader name in the README. */
function sample(readme: string, reader: string): string | undefined {
  return readme.match(
    new RegExp(`\\*\\*${reader}\\*\\*\\n\\n\`\`\`text\\n([\\s\\S]*?)\`\`\``),
  )?.[1];
}

it("the README's person and agent samples are exactly what acme check prints", () => {
  const readme = read("README.md");
  const stdout = read("test/golden/terminal.stdout.txt");
  // The prompt goes to stderr after the findings; the person answers `n`, and the rest of stdout follows.
  const split = stdout.lastIndexOf("\n\nnext:") + 1;
  const terminal =
    stdout.slice(0, split) + read("test/golden/terminal.stderr.txt") + "n\n" + stdout.slice(split);

  expect(sample(readme, "A person at a terminal")).toBe(`$ acme check\n${terminal}`);
  expect(sample(readme, "A coding agent")).toBe(
    `$ acme check\n${read("test/golden/agent.stdout.txt")}`,
  );
});
