// ESM with types, one entry per subpath export, and publint on the result.
import { defineConfig, type UserConfig } from "tsdown";

const subpaths = [
  "detect",
  "profile",
  "color",
  "budget",
  "github",
  "progress",
  "prompt",
  "envelope",
  "tree",
  "nostics",
  "consola",
  "out",
] as const;

const config: UserConfig = defineConfig({
  entry: {
    index: "src/index.ts",
    ...Object.fromEntries(subpaths.map((name) => [name, `src/${name}.ts`])),
  },
  format: ["esm"],
  fixedExtension: true,
  // isolatedDeclarations in tsconfig.json selects oxc's declaration emit: fast, and no deprecated tsgo backend.
  dts: true,
  clean: true,
  // whohosts is a devDependency inlined into dist, so readerly installs with no dependencies.
  deps: { alwaysBundle: ["whohosts", /^whohosts\//] },
  publint: true,
});

export default config;
