import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vite-plus/test";

const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8").replaceAll("\r\n", "\n");

it("the README's person and agent samples are what acme check prints", () => {
  const readme = read("README.md");
  expect(readme).toContain(read("test/golden/agent.stdout.txt"));
  for (const line of read("test/golden/terminal.stdout.txt").split("\n").filter(Boolean))
    expect(readme).toContain(`\n${line}\n`);
  expect(readme).toContain(read("test/golden/terminal.stderr.txt"));
});
