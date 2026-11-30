import { readFileSync } from "node:fs";
import { expect, it } from "vite-plus/test";
import { demoPath, demoSvg } from "../scripts/readme-demo.ts";

it("the README's picture matches what acme check prints; run `node scripts/readme-demo.ts` to redraw it", async () => {
  // A checkout with core.autocrlf turns the newline into CRLF; that is not a change to the picture.
  expect(readFileSync(demoPath, "utf8").replaceAll("\r\n", "\n")).toBe(await demoSvg());
});
