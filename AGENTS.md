# readerly

readerly works out who reads a CLI's output (a person, a coding agent, CI, a pipe or a program that asked for JSON) and shapes the output and input for that reader. `createOut` (`src/out.ts`) is the main entry. The layers under it are separate subpath exports: `detect`, `profile`, `color`, `budget`, `github`, `progress`, `prompt`, `envelope`, `tree`, `nostics`, `consola` and `out`. `src/index.ts` re-exports all of them and `processIo`. The design is in `design/design.md`; `DESIGN.md` is only the visual identity.

## Rules

- **No backwards compatibility.** When a format, flag, name or behaviour changes, delete the old one in the same change: no alias, fallback, migration, redirect or deprecation period, and no comment, test or doc about what it used to be. Code that reads the user's installed framework version or another tool's current format is not compatibility code.
- `src/io.ts` is the only module that reads `process` or the clock. `Io` (`src/types.ts`) is the process boundary: the rest takes an `Io` or the part it needs, such as an `Env`, so a test or the docs demo passes a fake. `vite.config.ts` bans `process`, `node:process` and `Date.now` in `src/` outside `io.ts` for this reason. Keep it that way instead of adding a lint-disable.
- `processIo()` reads `process` when called and uses getters, so importing readerly or never reading stdin opens nothing.
- Reader detection order, color precedence, exit codes and JSON errors on stdout are the shared contract in `design/design.md`. Do not change one in code alone.
- Strong agent markers beat weak ones, and a declared agent wins in CI (`src/registry.ts`, `src/detect.ts`).
- The `agent`, `json` and `jsonl` formats never contain color or GitHub annotations.
- The package is 0.x and ships ESM only, built by `tsdown`. `isolatedDeclarations` is on, so an export needs an explicit type wherever declaration emit can't infer it.
- `docs/` is the docs site, a separate Nuxt app on ViteHub Docs with its own style and Node 24. The root format skips `docs/` and `design/`, and the root lint skips `docs/` only, so a TS file under `design/` is linted. Vite Doctor scans the workspace in strict mode with no new warnings allowed. Document a Doctor exception at the line it covers. `docs/STRUCTURE.md` lists every docs page with its kind, its word budget and what it holds. Read it before you add or move a page, and keep a fact on the one page that holds it.

## Easy to break

- A new subpath export needs three edits: `exports` in `package.json`, `subpaths` in `tsdown.config.ts` and `src/index.ts`. `test/dist.test.ts` checks the built package and needs `pnpm build` first.
- `test/golden/*` are the expected output for each reader. `test/golden.test.ts` and the docs landing demo (`test/site-demo.test.ts`) both run against them. Change a golden only when the output change is intended, and update `design/design.md` with it.
- `test/readme.test.ts` runs the README examples and compares their output blocks, so a change in output text breaks the README.
- `docs/app/demo/run.ts` drives the real `createOut` with a fake `Io`, so an `Io` field change breaks the docs demo. `pnpm check` type-checks it through `test/site-demo.test.ts`.
- `src/types.ts` is the public type surface (`export type *`). A rename there is a breaking change.

## Quick checks

| Change                        | Command                                                        |
| ----------------------------- | -------------------------------------------------------------- |
| One module                    | `pnpm test run test/<module>.test.ts`                          |
| Output text for any reader    | `pnpm test run test/golden.test.ts test/reader-matrix.test.ts` |
| Reader detection              | `pnpm test run test/detect.test.ts test/agent.test.ts`         |
| README examples               | `pnpm test run test/readme.test.ts`                            |
| Docs demo (`docs/app/demo`)   | `pnpm test run test/site-demo.test.ts`                         |
| Lint and format changed files | `vp check --fix <files>`                                       |
| Lint, format and types        | `pnpm check`                                                   |
| The library before a PR       | `pnpm ready`                                                   |
| Package exports               | `pnpm build && pnpm test run test/dist.test.ts`                |
| Docs site                     | `pnpm --filter readerly-docs build`                            |
| Vite Doctor (workspace)       | `pnpm check:doctor`                                            |

`pnpm ready` runs format, build, lint, types, Vite Doctor and tests. PR CI also builds the docs site, so run the docs build for changes under `docs/` or to what the docs demo imports. The standalone `pnpm check:doctor` prepares the Nuxt manifest before scanning; it does not require a docs build.

## Conventions

- Comments say why, never what.
- A `catch` that swallows an error says why in one line.
- A fallback needs a caller that produces that input.
- If a change contradicts a statement in a doc, fix that statement in the same commit. Docs describe the current state.
