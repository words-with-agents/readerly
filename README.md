# readerly

Reader-aware output for CLIs. `readerly` detects who is reading a command's output (a person at a terminal, a coding agent, CI, a pipe, or a program asking for JSON) and shapes the output and accepted input for that reader.

Private while in development. Not published to npm. The design lives in [docs/design/design.md](docs/design/design.md).

## Develop

```sh
pnpm install
pnpm build      # tsdown + publint into dist/
pnpm check      # vp fmt --check, vp lint, tsrs --noEmit
pnpm test       # vp test
pnpm smoke      # after build: every export loads and its types resolve
```
