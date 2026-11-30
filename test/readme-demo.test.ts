import { readFileSync } from "node:fs";
import { expect, it } from "vite-plus/test";
import { demoPath, demoSvg } from "../scripts/readme-demo.ts";

it("the README's picture matches what acme check prints; run `node scripts/readme-demo.ts` to redraw it", async () => {
  expect(readFileSync(demoPath, "utf8")).toBe(await demoSvg());
});
