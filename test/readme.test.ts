import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vite-plus/test";

const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8").replaceAll("\r\n", "\n");

/** The first `text` block after `heading`, a line of its own such as `**A coding agent**` or `#agent`. */
function sample(markdown: string, heading: string): string | undefined {
  const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return markdown.match(new RegExp(`^${escaped}\\n\\n?\`\`\`text\\n([\\s\\S]*?)\`\`\``, "m"))?.[1];
}

function goldens() {
  const stdout = read("test/golden/terminal.stdout.txt");
  // The prompt goes to stderr after the findings; the person answers `n`, and the rest of stdout follows.
  const split = stdout.lastIndexOf("\n\nnext:") + 1;
  const terminal =
    stdout.slice(0, split) + read("test/golden/terminal.stderr.txt") + "n\n" + stdout.slice(split);
  return {
    person: `$ acme check\n${terminal}`,
    agent: `$ acme check\n${read("test/golden/agent.stdout.txt")}`,
  };
}

it("the README's person and agent samples are exactly what acme check prints", () => {
  const readme = read("README.md");
  const { person, agent } = goldens();
  expect(sample(readme, "**A person at a terminal**")).toBe(person);
  expect(sample(readme, "**A coding agent**")).toBe(agent);
});

it("the docs landing hero shows the same person and agent samples, and the GitHub Actions lines", () => {
  const landing = read("docs/content/index.md");
  const { person, agent } = goldens();
  expect(sample(landing, "#person")).toBe(person);
  expect(sample(landing, "#agent")).toBe(agent);
  expect(sample(landing, "#actions")).toBe(read("test/golden/actions.stderr.txt"));
});
