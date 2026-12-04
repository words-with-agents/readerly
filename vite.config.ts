import { defineConfig, type UserConfig } from "vite-plus";

// Only src/io.ts reads the process and the clock, so every other module runs against a fake `Io`.
const ioMessage = "Take an `Io` instead; only src/io.ts touches `process` and the clock.";

const config: UserConfig = defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
  },
  staged: {
    "*": "vp check --fix",
  },
  // The design docs are comark, which the Markdown formatter would reflow, and the docs site is a Nuxt app
  // with its own style, checked by its build and Vite Doctor.
  fmt: { ignorePatterns: ["**/dist/**", "design/**", "docs/**"] },
  lint: {
    ignorePatterns: ["**/dist/**", "docs/**"],
    options: { typeAware: true, typeCheck: false },
    overrides: [
      {
        files: ["src/**"],
        rules: {
          "typescript/no-explicit-any": "error",
          "typescript/no-unnecessary-condition": "error",
          "typescript/no-unnecessary-type-assertion": "error",
          "no-restricted-globals": ["error", { name: "process", message: ioMessage }],
          "no-restricted-properties": [
            "error",
            { object: "Date", property: "now", message: ioMessage },
          ],
          "no-restricted-imports": [
            "error",
            {
              paths: ["process", "node:process"].map((name) => ({ name, message: ioMessage })),
            },
          ],
        },
      },
      {
        files: ["src/io.ts"],
        rules: {
          "no-restricted-globals": "off",
          "no-restricted-properties": "off",
          "no-restricted-imports": "off",
        },
      },
    ],
  },
});

export default config;
