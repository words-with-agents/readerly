// After `pnpm build`: every export loads by self-reference, and its types resolve.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
  name: string;
  exports: Record<string, unknown>;
};
const specifiers = Object.keys(pkg.exports)
  .filter((key) => key !== "./package.json")
  .map((key) => pkg.name + key.slice(1));

for (const specifier of specifiers) await import(specifier);

// The probe sits inside the package so `readerly/<sub>` resolves through its own exports.
const dir = mkdtempSync(join(root, ".smoke-"));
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
  execFileSync(join(root, "node_modules/.bin/tsrs"), ["--noEmit", "-p", dir], { stdio: "inherit" });
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log(`smoke: ${specifiers.length} exports load and their types resolve`);
