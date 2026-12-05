import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createConsola } from "consola";
import { describe, expect, it } from "vite-plus/test";
import { type ConsolaReporterLike, consolaReporter } from "../src/consola.ts";
import { detect } from "../src/detect.ts";
import { nosticsFormatter } from "../src/nostics.ts";
import type { Env } from "../src/types.ts";
import { nuxtB4013 } from "./fixtures/nuxt-b4013.ts";

const golden = (name: string) => readFileSync(join(import.meta.dirname, "golden", name), "utf8");

const agentEnv = { AI_AGENT: "claude-code" };
const actionsEnv = { CI: "true", GITHUB_ACTIONS: "true" };

/** A real consola whose streams record what they get, with the reporter seeing the same env and TTY. */
function setup(
  env: Env,
  isTTY = false,
  fallback?: (logger: ReturnType<typeof createConsola>) => ConsolaReporterLike,
) {
  const written = { stdout: "", stderr: "" };
  const sink = (name: "stdout" | "stderr") => ({
    isTTY,
    write: (chunk: string) => ((written[name] += chunk), true),
  });
  const io = { env, stdout: sink("stdout"), stderr: sink("stderr"), stdin: { isTTY } };
  // consola types its streams as Node's WriteStream; it only calls `write` on them.
  const logger = createConsola({
    level: 5,
    stdout: io.stdout as never,
    stderr: io.stderr as never,
  });
  logger.setReporters([consolaReporter({ io, ...(fallback && { fallback: fallback(logger) }) })]);
  return { logger, written };
}

const detection = (env: Env) => detect({ env, stdout: {}, stderr: {}, stdin: {} });

describe("consolaReporter for an agent", () => {
  it("prints Nuxt's NUXT_B4013 from nosticsFormatter as one plain line", () => {
    const { logger, written } = setup(agentEnv);
    logger.warn(nosticsFormatter(detection(agentEnv))(nuxtB4013()));
    expect(written).toEqual({ stdout: "", stderr: golden("nuxt-b4013/consola-agent.txt") });
  });

  it("writes type, tag and the args the way consola's basic reporter joins them", () => {
    const { logger, written } = setup(agentEnv);
    logger.withTag("nuxt").info("ready in", 12, "ms", { port: 3000 });
    logger.log("no tag");
    expect(written.stdout).toBe("info nuxt ready in 12 ms { port: 3000 }\nlog no tag\n");
  });

  it("sends fatal, error and warn to stderr, the rest to stdout", () => {
    const { logger, written } = setup(agentEnv);
    logger.fatal("a");
    logger.error("b");
    logger.warn("c");
    logger.success("d");
    expect(written).toEqual({ stdout: "success d\n", stderr: "fatal a\nerror b\nwarn c\n" });
  });

  it("drops color and blank lines", () => {
    const { logger, written } = setup(agentEnv);
    logger.info("\u001B[1mbold\u001B[22m\n\nnext");
    expect(written.stdout).toBe("info bold\nnext\n");
  });

  it("prints an error as its message, its stack frames and its cause", () => {
    const { logger, written } = setup(agentEnv);
    logger.error(new Error("outer", { cause: new Error("inner") }));
    const lines = written.stderr.trimEnd().split("\n");
    expect(lines[0]).toBe("error outer");
    expect(lines[1]).toMatch(/^ {2}at /);
    expect(lines).toContain("  [cause]: inner");
  });

  it.each([
    ["connection reset", "connection reset"],
    [{ code: "ECONNRESET" }, "{ code: 'ECONNRESET' }"],
    [false, "false"],
  ])("prints a non-Error cause (%j)", (cause, expected) => {
    const { logger, written } = setup(agentEnv);
    logger.error(new Error("request failed", { cause }));
    expect(written.stderr).toContain(`\n  [cause]: ${expected}\n`);
  });

  it("writes through __write when consola has wrapped the stream", () => {
    const written: string[] = [];
    const stderr = {
      write: () => expect.fail("the wrapped write loops back into consola"),
      __write: (chunk: string) => void written.push(chunk),
    };
    const reporter = consolaReporter({ detection: detection(agentEnv) });
    reporter.log(
      { type: "warn", level: 1, tag: "", args: ["careful"], date: new Date() },
      { options: { stderr } },
    );
    expect(written).toEqual(["warn careful\n"]);
  });

  it("prints a box as plain lines", () => {
    const { logger, written } = setup(agentEnv);
    logger.box({ title: "Nuxt 4.7.0", message: "Local: http://localhost:3000\nNetwork: off" });
    expect(written.stdout).toBe("Nuxt 4.7.0\nLocal: http://localhost:3000\nNetwork: off\n");
  });
});

it.each([agentEnv, actionsEnv])("strips color from tags and box titles with %j", (env) => {
  const { logger, written } = setup(env);
  const scoped = logger.withTag("\u001B[32mnuxt\u001B[39m");
  scoped.warn("slow build");
  scoped.box({ title: "\u001B[32mNuxt\u001B[39m", message: "Ready" });
  expect(written.stdout).toBe("nuxt\nNuxt\nReady\n");
  expect(written.stderr).toBe(
    "warn nuxt slow build\n" + (env === actionsEnv ? "::warning title=nuxt::slow build\n" : ""),
  );
});

describe("consolaReporter in GitHub Actions", () => {
  it("keeps the one ::warning line nosticsFormatter added", () => {
    const { logger, written } = setup(actionsEnv);
    logger.warn(nosticsFormatter(detection(actionsEnv))(nuxtB4013()));
    expect(written.stderr).toBe(`warn ${golden("nuxt-b4013/actions.txt")}`);
    expect(written.stderr.match(/^::warning/gm)).toHaveLength(1);
  });

  it("keeps a workflow command without properties", () => {
    const { logger, written } = setup(actionsEnv);
    logger.warn("Validation failed\n::warning::missing count");
    expect(written.stderr).toBe("warn Validation failed\n::warning::missing count\n");
  });

  it.each(["::warningCount is missing", "::warning title=Validation failed"])(
    "adds an annotation when %s is not a workflow command",
    (line) => {
      const { logger, written } = setup(actionsEnv);
      logger.warn(`Validation failed\n${line}`);
      expect(written.stderr).toBe(
        `warn Validation failed\n${line}\n::warning::Validation failed%0A${line}\n`,
      );
    },
  );

  it("adds a workflow command to a warn, error or fatal that has none", () => {
    const { logger, written } = setup(actionsEnv);
    logger.withTag("nuxt").warn("slow build");
    logger.error("100% failed\nsee above");
    logger.info("done");
    expect(written).toEqual({
      stdout: "info done\n",
      stderr: [
        "warn nuxt slow build",
        "::warning title=nuxt::slow build",
        "error 100% failed",
        "see above",
        "::error::100%25 failed%0Asee above",
        "",
      ].join("\n"),
    });
  });
});

describe("consolaReporter for everyone else", () => {
  it("hands a person's logs to consola's own reporter, as the docs wire it", () => {
    const { logger, written } = setup(
      { TERM: "xterm-256color" },
      true,
      (l) => l.options.reporters[0]!,
    );
    const expected = { stdout: "", stderr: "" };
    const reference = createConsola({
      stdout: { write: (chunk: string) => (expected.stdout += chunk) } as never,
      stderr: { write: (chunk: string) => (expected.stderr += chunk) } as never,
    });
    logger.warn("careful `here`");
    reference.warn("careful `here`");
    expect(written).toEqual(expected);
    expect(written.stderr).not.toBe("warn careful `here`\n");
  });

  it("hands CI outside GitHub Actions to the fallback", () => {
    const calls: string[] = [];
    const { logger, written } = setup({ CI: "true", GITLAB_CI: "true" }, false, () => ({
      log: (logObj) => void calls.push(`${logObj.type} ${String(logObj.args[0])}`),
    }));
    logger.error("broke");
    expect(calls).toEqual(["error broke"]);
    expect(written).toEqual({ stdout: "", stderr: "" });
  });

  it("prints the plain line when there is no fallback", () => {
    const { logger, written } = setup({ TERM: "xterm-256color" }, true);
    logger.warn("careful");
    expect(written.stderr).toBe("warn careful\n");
  });
});
