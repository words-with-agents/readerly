import { describe, expect, it } from "vite-plus/test";
import { createStyle } from "../src/color.ts";
import { detect } from "../src/detect.ts";
import { actionRequired, failure } from "../src/envelope.ts";
import { resolveProfile } from "../src/profile.ts";
import { agentRenderer, row } from "../src/renderers/agent.ts";
import type {
  DiagnosticRecord,
  Entry,
  RenderContext,
  RunState,
  Severity,
  Status,
} from "../src/types.ts";
import { countDiagnostics, golden as readGolden } from "./fixtures/renderers.ts";
import { findings } from "./golden/check.ts";

const golden = readGolden("agent.stdout.txt");

const agentDetection = detect({
  env: { CLAUDECODE: "1" },
  stdout: { isTTY: false },
  stderr: { isTTY: false },
  stdin: { isTTY: false },
});

function context(argv: string[] = []): RenderContext {
  const profile = resolveProfile({ tool: "acme", argv, detection: agentDetection, env: {} });
  return { profile, style: createStyle(false), maxRows: Infinity };
}

function run(entries: Entry[], extra: Partial<RunState> = {}): RunState {
  const diagnostics = entries.flatMap((e) => (e.type === "diagnostic" ? [e.diagnostic] : []));
  const counts = countDiagnostics(diagnostics);
  return {
    tool: "acme",
    command: "check",
    schema: "acme.check/v1",
    rerun: "acme check",
    entries,
    counts,
    result: {},
    status: counts.error > 0 ? "failed" : "ok",
    part: "whole",
    ...extra,
  };
}

const diagnostic = (d: DiagnosticRecord): Entry => ({ type: "diagnostic", diagnostic: d });

function checkRun(): RunState {
  return run(
    [
      ...findings.map((f) => diagnostic(f)),
      { type: "next", command: "acme check --fix", reason: "applies 2 safe fixes" },
      { type: "next", command: "acme explain <code>", reason: "explains one code" },
    ],
    { summary: "in 212 files (0.8s)", status: "failed", result: { files: 212, durationMs: 840 } },
  );
}

it("matches the agent golden byte for byte", () => {
  expect(context().profile.format).toBe("agent");
  expect(agentRenderer.render(checkRun(), context())).toEqual({ stdout: golden });
});

it("reserves room for the footer only when the last newline exceeds the budget", () => {
  const render = (budget: number) =>
    agentRenderer.render(checkRun(), context(["--max-chars", String(budget)])).stdout;
  expect(render(golden.length)).toBe(golden);
  expect(render(golden.length - 1)).toContain("hidden:");
});

it("shows why and docs only with --full", () => {
  const entries = [
    diagnostic({
      severity: "error",
      code: "A1",
      message: "Broken",
      why: "Because",
      fix: "Mend it",
    }),
    diagnostic({ severity: "warn", message: "Odd?", docs: "https://acme.dev/a2" }),
  ];
  expect(agentRenderer.render(run(entries), context()).stdout).toBe(
    "acme check: failed. 1 error, 1 warning.\nerror A1 Broken. fix: Mend it\nwarn Odd?\n",
  );
  expect(agentRenderer.render(run(entries), context(["--full"])).stdout).toBe(
    [
      "acme check: failed. 1 error, 1 warning.",
      "error A1 Broken. why: Because. fix: Mend it",
      "warn Odd? docs: https://acme.dev/a2",
      "",
    ].join("\n"),
  );
});

it("puts logs after the rows and hides them first", () => {
  const logs = [1, 2, 3].map((n): Entry => ({
    type: "log",
    message: `Applied fix number ${n} to the project.`,
  }));
  const entries: Entry[] = [
    logs[0]!,
    diagnostic({ severity: "warn", code: "W1", message: "Careful" }),
    ...logs.slice(1),
    { type: "next", command: "acme explain <code>" },
  ];
  expect(agentRenderer.render(run(entries), context()).stdout).toBe(
    [
      "acme check: ok. 1 warning.",
      "warn W1 Careful",
      "Applied fix number 1 to the project.",
      "Applied fix number 2 to the project.",
      "Applied fix number 3 to the project.",
      "next: acme explain <code>",
      "",
    ].join("\n"),
  );
  const tight = agentRenderer.render(run(entries), context(["--max-chars", "179"])).stdout!;
  expect(tight).toBe(
    [
      "acme check: ok. 1 warning.",
      "warn W1 Careful",
      "next: acme explain <code>",
      "hidden: 3 log. rerun: acme check --full, or acme check --format json",
      "",
    ].join("\n"),
  );
});

it("names each hidden severity in the footer", () => {
  const entries = [
    diagnostic({ severity: "error", code: "E1", message: "Broken" }),
    ...Array.from({ length: 14 }, (_, i) =>
      diagnostic({ severity: "warn", code: "W1", message: `Warning number ${i}` }),
    ),
  ];
  const stdout = agentRenderer.render(run(entries), context(["--max-chars", "150"])).stdout!;
  expect(stdout).toBe(
    [
      "acme check: failed. 1 error, 14 warnings.",
      "error E1 Broken",
      "hidden: 14 warn. rerun: acme check --full, or acme check --format json",
      "",
    ].join("\n"),
  );
});

it("prints line 1 and the footer past the budget", () => {
  const entries = [diagnostic({ severity: "error", code: "E1", message: "Broken" })];
  expect(agentRenderer.render(run(entries), context(["--max-chars", "10"])).stdout).toBe(
    "acme check: failed. 1 error.\nhidden: 1 error. rerun: acme check --full, or acme check --format json\n",
  );
});

describe("the answer", () => {
  const answer = Array.from({ length: 30 }, (_, i) => `line ${i}`).join("\n");
  const entries: Entry[] = [
    diagnostic({ severity: "warn", code: "W1", message: "Careful" }),
    { type: "next", command: "acme explain <code>" },
  ];

  it("replaces the rows under line 1", () => {
    expect(agentRenderer.render(run(entries, { answer: "a\nb\n" }), context()).stdout).toBe(
      "acme check: ok. 1 warning.\na\nb\nnext: acme explain <code>\n",
    );
  });

  it("is cut at a line boundary with the footer", () => {
    const stdout = agentRenderer.render(
      run(entries, { answer }),
      context(["--max-chars", "200"]),
    ).stdout!;
    expect(stdout.length).toBeLessThanOrEqual(200);
    const lines = stdout.split("\n");
    expect(lines[0]).toBe("acme check: ok. 1 warning.");
    expect(lines.slice(1, -3)).toEqual(
      Array.from({ length: lines.length - 4 }, (_, i) => `line ${i}`),
    );
    expect(lines.at(-3)).toBe("next: acme explain <code>");
    expect(lines.at(-2)).toBe(
      `hidden: ${34 - lines.length} lines. rerun: acme check --full, or acme check --format json`,
    );
  });
});

describe("failures", () => {
  it("puts a failure's line 1, fix and rerun on stdout", () => {
    const state = run([], {
      status: "failed",
      failure: failure("runtime", "Cannot read acme.config.ts", {
        fix: "Create the config with acme init",
        why: "It is required",
        rerun: "acme check --config other.ts",
      }),
    });
    expect(agentRenderer.render(state, context())).toEqual({
      stdout: [
        "acme check: failed. Cannot read acme.config.ts.",
        "fix: Create the config with acme init",
        "rerun: acme check --config other.ts",
        "",
      ].join("\n"),
    });
  });

  it("lists what an action_required needs", () => {
    const { failure: f } = actionRequired(
      "Account is required.",
      [{ field: "account", flag: "--account", env: "ACME_ACCOUNT", choices: ["personal", "team"] }],
      { fix: "Pass it with --account.", rerun: "acme deploy --account <account>" },
    );
    const state = run([], { command: "deploy", status: "action_required", failure: f });
    expect(agentRenderer.render(state, context()).stdout).toBe(
      [
        "acme deploy: action required. Account is required.",
        "fix: Pass it with --account.",
        "missing: --account (ACME_ACCOUNT), one of personal, team",
        "rerun: acme deploy --account <account>",
        "",
      ].join("\n"),
    );
  });

  it("words an action_required verdict without a failure", () => {
    const state = run([{ type: "next", command: "acme check --fix" }], {
      status: "action_required",
    });
    expect(agentRenderer.render(state, context()).stdout).toBe(
      "acme check: action required. no problems.\nnext: acme check --fix\n",
    );
  });
});

describe("property: the budget", () => {
  // mulberry32: small, seeded, deterministic.
  function prng(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const severities: Severity[] = ["error", "warn", "info"];
  const words = ["route", "alias", "handler", "env", "await", "config", "plugin", "scope"];

  function sample(random: () => number) {
    const int = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
    const pick = <T>(list: readonly T[]): T => list[int(0, list.length - 1)]!;
    const text = (n: number) => Array.from({ length: n }, () => pick(words)).join(" ");
    const entries: Entry[] = [];
    for (let i = int(0, 120); i > 0; i--) {
      const roll = random();
      if (roll < 0.8) {
        const d: DiagnosticRecord = {
          severity: pick(severities),
          code: `ACME${String(int(1, 6)).padStart(3, "0")}`,
          message: text(int(1, 20)),
          ...(random() < 0.6 ? { fix: text(int(1, 12)) } : {}),
          ...(random() < 0.7 ? { file: `src/${pick(words)}.ts`, line: int(1, 999) } : {}),
        };
        entries.push(diagnostic(d));
      } else if (roll < 0.9) {
        entries.push({ type: "log", message: text(int(1, 10)) });
      } else {
        entries.push({ type: "next", command: `acme ${pick(words)}`, reason: text(int(1, 4)) });
      }
    }
    const status: Status = pick(["ok", "failed", "action_required"]);
    const summary = random() < 0.5 ? `in ${int(1, 9999)} files` : undefined;
    return { entries, status, summary, budget: int(200, 8000) };
  }

  it("keeps 200 random runs within max(budget, line 1 + footer)", () => {
    const random = prng(0x5eed);
    let cut = 0;
    for (let i = 0; i < 200; i++) {
      const { entries, status, summary, budget } = sample(random);
      const state = run(entries, { status, ...(summary === undefined ? {} : { summary }) });
      const stdout = agentRenderer.render(state, context(["--max-chars", String(budget)])).stdout!;
      const lines = stdout.slice(0, -1).split("\n");
      const footer = lines.at(-1)!.startsWith("hidden: ") ? lines.at(-1)! : undefined;
      const floor = lines[0]!.length + 1 + (footer === undefined ? 0 : footer.length + 1);

      expect(stdout.endsWith("\n")).toBe(true);
      expect(stdout.length).toBeLessThanOrEqual(Math.max(budget, floor));
      expect(lines[0]).toBe(
        agentRenderer.render({ ...state, entries: [] }, context()).stdout!.trimEnd(),
      );

      const all = new Map<string, number>();
      const expected = new Map<string, string[]>();
      for (const entry of entries) {
        const key = entry.type === "diagnostic" ? entry.diagnostic.severity : entry.type;
        all.set(key, (all.get(key) ?? 0) + 1);
        const line = agentRenderer.render(run([entry]), context()).stdout!.split("\n")[1]!;
        expected.set(key, [...(expected.get(key) ?? []), line]);
      }
      const body = lines.slice(1, footer === undefined ? undefined : -1);
      const printed = new Map<string, number>();
      for (const line of body) {
        const key =
          /^(error|warn|info) /.exec(line)?.[1] ?? (line.startsWith("next: ") ? "next" : "log");
        expect(expected.get(key)).toContain(line);
        printed.set(key, (printed.get(key) ?? 0) + 1);
      }

      const firstWarn = body.findIndex((line) => line.startsWith("warn "));
      const lastError = body.findLastIndex((line) => line.startsWith("error "));
      if (firstWarn !== -1) {
        expect(lastError).toBeLessThan(firstWarn);
        expect(printed.get("error") ?? 0).toBe(all.get("error") ?? 0);
      }

      const hidden = new Map<string, number>();
      for (const [key, n] of all) {
        const missing = n - (printed.get(key) ?? 0);
        if (missing > 0) hidden.set(key, missing);
      }
      if (hidden.size > 0) cut++;
      if (hidden.size === 0) {
        expect(footer).toBeUndefined();
      } else {
        const named = new Map(
          footer!
            .slice("hidden: ".length, footer!.indexOf(". rerun: "))
            .split(", ")
            .map((part) => [part.split(" ")[1]!, Number(part.split(" ")[0])] as const),
        );
        expect(named).toEqual(hidden);
        expect(footer).toMatch(/\. rerun: acme check --full, or acme check --format json$/);
      }
    }
    expect(cut).toBeGreaterThan(50);
    expect(cut).toBeLessThan(150);
  });
});

describe("agent failures under the budget", () => {
  it("drops fix before the verdict, missing and rerun, and says so", () => {
    const { failure: f } = actionRequired(
      "Account is required.",
      [{ field: "account", flag: "--account" }],
      { fix: "x".repeat(200), rerun: "acme deploy --account <account>" },
    );
    const state = run([], { status: "action_required", failure: f });
    expect(agentRenderer.render(state, context(["--max-chars", "200"])).stdout).toBe(
      [
        "acme check: action required. Account is required.",
        "missing: --account",
        "rerun: acme deploy --account <account>",
        "hidden: fix. rerun: acme check --full",
        "",
      ].join("\n"),
    );
  });
});

it("words empty fields like the text renderer: no `()` reason, no bare location", () => {
  const entries: Entry[] = [
    diagnostic({ severity: "warn", code: "W1", message: "Careful", file: "", line: 3 }),
    { type: "next", command: "acme fix", reason: "" },
  ];
  expect(agentRenderer.render(run(entries), context()).stdout).toBe(
    "acme check: ok. 1 warning.\nwarn W1 Careful\nnext: acme fix\n",
  );
  const missing = actionRequired("Need a name.", [{ field: "name", env: "", choices: [] }]);
  expect(agentRenderer.render(run([], { failure: missing.failure }), context()).stdout).toContain(
    "\nmissing: name\n",
  );
});

it("formats row multiline breaks, punctuation stops, and empty fields identically", () => {
  expect(
    row(
      {
        severity: "error",
        code: "E1",
        file: "src/a.ts",
        line: 4,
        column: 2,
        message: "Line one\r\n  line two\u2028line three\u2029line four!",
        why: "Because\n  reasons?",
        fix: "Fix it.",
        docs: "  https://acme.dev/e1\n",
      },
      true,
    ),
  ).toBe(
    "error E1 src/a.ts:4:2 Line one line two line three line four! why: Because reasons? fix: Fix it. docs: https://acme.dev/e1",
  );
  expect(row({ message: "" }, false)).toBe("");
  expect(row({ message: "", fix: "Retry" }, false)).toBe(". fix: Retry");
  expect(row({ severity: "info", message: "Done." }, false)).toBe("info Done.");
});
