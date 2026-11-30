import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { processIo } from "../src/io.ts";

const root = join(import.meta.dirname, "..");
const src = join(root, "src");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith(".ts") ? [path] : [];
  });
}

describe("process boundary", () => {
  it("only src/io.ts touches process or Date.now", () => {
    const offenders = sourceFiles(src)
      .filter((file) => file !== join(src, "io.ts"))
      .flatMap((file) =>
        readFileSync(file, "utf8")
          .split("\n")
          .map((line, index) => ({ file, line: index + 1, text: line }))
          .filter(({ text }) =>
            /\bprocess\s*[.[]|["'](node:)?process["']|\bDate\.now\b/.test(text),
          ),
      )
      .map(({ file, line, text }) => `${file.slice(root.length + 1)}:${line}: ${text.trim()}`);
    expect(offenders).toEqual([]);
  });

  it("processIo reads the process when called", () => {
    const io = processIo();
    expect(io.env).toBe(process.env);
    expect(io.stdout).toBe(process.stdout);
    expect(io.stderr).toBe(process.stderr);
    expect(io.stdin).toBe(process.stdin);
    expect(typeof io.now()).toBe("number");
  });
});

describe("package", () => {
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
    private?: boolean;
    publishConfig?: unknown;
    dependencies?: unknown;
    exports: Record<string, unknown>;
  };

  it("publishes publicly with provenance and has no runtime dependencies", () => {
    expect(pkg.private).toBeUndefined();
    expect(pkg.publishConfig).toEqual({ access: "public", provenance: true });
    expect(pkg.dependencies).toBeUndefined();
  });

  it("exports a source module for every subpath", () => {
    const subpaths = Object.keys(pkg.exports).filter((key) => key !== "./package.json");
    const files = new Set(readdirSync(src));
    for (const key of subpaths) {
      expect(files.has(key === "." ? "index.ts" : `${key.slice(2)}.ts`), key).toBe(true);
    }
  });
});
