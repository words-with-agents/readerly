// Needs `pnpm build` first: it checks the package as a user gets it, from dist.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vite-plus/test";

const root = join(import.meta.dirname, "..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
  name: string;
  exports: Record<string, unknown>;
};
const specifiers = Object.keys(pkg.exports)
  .filter((key) => key !== "./package.json")
  .map((key) => pkg.name + key.slice(1));

it("loads every export by self-reference", () => {
  // Node does the loading: Vite may not resolve a package's reference to itself.
  const code = `for (const s of ${JSON.stringify(specifiers)}) await import(s);`;
  execFileSync("node", ["--input-type=module", "-e", code], { cwd: root, stdio: "pipe" });
});

it("loads prompt and consola built-ins only when used", () => {
  const distDir = join(root, "dist");
  const visited = new Set<string>();
  const queue = ["index.mjs", "out.mjs", "prompt.mjs", "consola.mjs"];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (visited.has(file)) continue;
    visited.add(file);
    const source = readFileSync(join(distDir, file), "utf8");
    for (const match of source.matchAll(
      /^\s*(?:import|export)\b[^;]*?\bfrom\s*["']([^"']+)["']/gm,
    )) {
      const target = match[1]!;
      expect(target).not.toBe("node:readline");
      expect(target).not.toBe("node:util");
      expect(target).not.toBe("node:fs/promises");
      if (target.startsWith("./")) queue.push(target.slice(2));
    }
  }
  expect(visited.size).toBeGreaterThan(1);
});

it("resolves the types of every export", () => {
  // The probe sits inside the package so `readerly/<sub>` resolves through its own exports.
  const dir = mkdtempSync(join(root, ".dist-test-"));
  try {
    const probe = specifiers.map(
      (s, i) => `import type * as M${i} from "${s}";\nexport type T${i} = typeof M${i};`,
    );
    writeFileSync(join(dir, "probe.ts"), probe.join("\n") + "\n");
    writeFileSync(
      join(dir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          noEmit: true,
          strict: true,
          module: "nodenext",
          moduleResolution: "nodenext",
          target: "esnext",
          types: ["node"],
          typeRoots: [join(root, "node_modules/@types")],
        },
        files: ["probe.ts"],
      }),
    );
    execFileSync(join(root, "node_modules/.bin/tsrs"), ["--noEmit", "-p", dir], { stdio: "pipe" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);
