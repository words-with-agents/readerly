import { describe, expect, it } from "vite-plus/test";
import { actionRequired } from "../src/envelope.ts";
import { createOut } from "../src/out.ts";
import type { Io } from "../src/types.ts";
import { golden } from "./fixtures/renderers.ts";
import { check } from "./golden/check.ts";

/** A pipe on every stream, no agent or CI markers, and what each stream got. */
function pipeIo(): Io & { stdout: { text: string }; stderr: { text: string } } {
  const sink = () => ({
    text: "",
    isTTY: false,
    write(chunk: string) {
      this.text += chunk;
      return true;
    },
  });
  return { env: {}, stdout: sink(), stderr: sink(), stdin: { isTTY: false }, now: () => 0 };
}

describe("json", () => {
  it("writes the golden document for check", async () => {
    const io = pipeIo();
    expect(await check(["--format", "json"], io)).toBe(1);
    expect(io.stdout.text).toBe(golden("json.stdout.json"));
    expect(io.stderr.text).toBe("");
  });

  it("--json is the same document", async () => {
    const io = pipeIo();
    await check(["--json"], io);
    expect(io.stdout.text).toBe(golden("json.stdout.json"));
  });

  it("checks strong agent markers once when writing JSON to a pipe", () => {
    const io = pipeIo();
    let reads = 0;
    io.env = {
      FORCE_COLOR: "3",
      get CLAUDECODE() {
        reads++;
        return undefined;
      },
    };
    const out = createOut({ tool: "acme", command: "check", argv: ["--json"], io });
    out.error("left behind");
    out.log("narration");
    expect(out.fail(new Error("x"))).toBe(1);
    expect(reads).toBe(1);
    expect(io.stderr.text).toBe("");
    expect(JSON.parse(io.stdout.text)).toEqual({
      schema: "acme.check/v1",
      status: "failed",
      error: { message: "x" },
    });
  });

  it("carries missing and rerun for an action_required", () => {
    const io = pipeIo();
    const out = createOut({ tool: "acme", command: "deploy", argv: ["--json"], io });
    const code = out.fail(
      actionRequired(
        "Account is required.",
        [{ field: "account", flag: "--account", choices: ["personal", "team"] }],
        { code: "ACME_INPUT", rerun: "acme deploy --account <account>" },
      ),
    );
    expect(code).toBe(2);
    expect(JSON.parse(io.stdout.text)).toEqual({
      schema: "acme.deploy/v1",
      status: "action_required",
      error: { code: "ACME_INPUT", message: "Account is required." },
      missing: [{ field: "account", flag: "--account", choices: ["personal", "team"] }],
      rerun: "acme deploy --account <account>",
    });
  });

  it("leaves logs out and keeps the written answer", () => {
    const io = pipeIo();
    const out = createOut({ tool: "acme", argv: ["--json"], io });
    out.log("narration");
    out.write("the answer");
    expect(out.end()).toBe(0);
    const doc = JSON.parse(io.stdout.text);
    expect(doc).toMatchObject({ schema: "acme.run/v1", status: "ok", diagnostics: [], next: [] });
    expect(doc.answer).toBe("the answer");
    expect(io.stdout.text).not.toContain("narration");
  });
});

describe("jsonl", () => {
  it("writes the golden records for check", async () => {
    const io = pipeIo();
    expect(await check(["--format", "jsonl"], io)).toBe(1);
    expect(io.stdout.text).toBe(golden("jsonl.stdout.jsonl"));
    expect(io.stderr.text).toBe("");
  });

  it("writes lines that all parse and carry a type", async () => {
    const io = pipeIo();
    await check(["--format=jsonl"], io);
    const lines = io.stdout.text.trimEnd().split("\n");
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) expect(typeof JSON.parse(line).type).toBe("string");
  });

  it("streams each record as it arrives, the version record first", () => {
    const io = pipeIo();
    const out = createOut({ tool: "acme", version: "1.0.0", argv: ["--format", "jsonl"], io });
    out.log("Scanning");
    const first = io.stdout.text
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l));
    expect(first).toEqual([
      { type: "version", schema: "acme.run/v1", tool: "acme@1.0.0" },
      { type: "log", message: "Scanning" },
    ]);
    out.warn({ code: "W1", message: "careful" });
    expect(io.stdout.text.split("\n").filter(Boolean).at(-1)).toBe(
      '{"type":"diagnostic","severity":"warn","code":"W1","message":"careful"}',
    );
    expect(out.end()).toBe(0);
    expect(JSON.parse(io.stdout.text.trimEnd().split("\n").at(-1) as string)).toEqual({
      type: "result",
      status: "ok",
      message: "1 warning",
      data: {},
    });
  });

  it("writes the version, an error and the result on failure", () => {
    const io = pipeIo();
    const out = createOut({ tool: "acme", argv: ["--format", "jsonl"], io });
    expect(out.fail(new Error("disk full"))).toBe(1);
    expect(
      io.stdout.text
        .trimEnd()
        .split("\n")
        .map((l) => JSON.parse(l)),
    ).toEqual([
      { type: "version", schema: "acme.run/v1", tool: "acme" },
      { type: "error", message: "disk full" },
      { type: "result", status: "failed", message: "disk full", data: {} },
    ]);
  });
});
