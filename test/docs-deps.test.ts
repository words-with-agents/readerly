// ViteHub Docs turns Comments on for a site on vite-hub/nuxt and resolves @vite-hub/comments from docs/. pnpm's bin
// shims also find hoisted packages, so only a direct `node node_modules/nuxt/bin/nuxt.mjs dev` shows a missing one.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vite-plus/test";

const read = (file: string) => readFileSync(join(import.meta.dirname, "../docs", file), "utf8");

it("the docs site declares the Comments package it has on", () => {
  expect(read("nuxt.config.ts")).not.toMatch(/comments:\s*false/);
  const { dependencies } = JSON.parse(read("package.json")) as {
    dependencies: Record<string, string>;
  };
  expect(dependencies).toHaveProperty(["@vite-hub/comments"]);
});
