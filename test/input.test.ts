import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { FailureError } from "../src/envelope.ts";
import { readInput } from "../src/prompt.ts";
import type { StdinLike } from "../src/types.ts";

let dir = "";
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "readerly-input-"));
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

const untouchable: StdinLike = new Proxy({} as StdinLike, {
  get() {
    throw new Error("stdin was touched");
  },
});

async function usageFailure(run: Promise<unknown>): Promise<FailureError> {
  const error = await run.then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
  expect(error).toBeInstanceOf(FailureError);
  const failureError = error as FailureError;
  expect(failureError.failure.kind).toBe("usage");
  expect(failureError.failure.exitCode).toBe(2);
  return failureError;
}

describe("readInput", () => {
  it("gives undefined without a source and leaves stdin alone", async () => {
    expect(await readInput(undefined, { stdin: untouchable })).toBeUndefined();
  });

  it("parses inline JSON without reading stdin", async () => {
    expect(await readInput('{"account":"team"}', { stdin: untouchable })).toEqual({
      account: "team",
    });
  });

  it("reads @file from the path as given", async () => {
    const path = join(dir, "input.json");
    await writeFile(path, '{"account":"personal","count":2}');
    expect(await readInput(`@${path}`, { stdin: untouchable })).toEqual({
      account: "personal",
      count: 2,
    });
  });

  it("reads @- from stdin to the end", async () => {
    const stdin = Readable.from([Buffer.from('{"acc'), Buffer.from('ount":'), '"team"}']);
    expect(await readInput("@-", { stdin })).toEqual({ account: "team" });
  });

  it("reports a stdin read error as usage without exposing the stream error", async () => {
    const stdin = {
      async *[Symbol.asyncIterator]() {
        yield '{"account":';
        throw new Error("interrupted while reading private input");
      },
    };
    const error = await usageFailure(readInput("@-", { stdin }));
    expect(error.message).toBe("--input @- could not read stdin.");
  });

  it("fails on bad inline JSON naming --input", async () => {
    const error = await usageFailure(readInput("{account:", { stdin: untouchable }));
    expect(error.message).toMatch(/^--input is not valid JSON/);
  });

  it("fails on a missing file naming the path and --input", async () => {
    const path = join(dir, "nope.json");
    const error = await usageFailure(readInput(`@${path}`));
    expect(error.message).toContain(`--input could not read ${path}`);
  });

  it("fails on bad JSON in a file naming the file", async () => {
    const path = join(dir, "bad.json");
    await writeFile(path, "not json");
    const error = await usageFailure(readInput(`@${path}`));
    expect(error.message).toMatch(new RegExp(`^--input @${path} is not valid JSON`));
  });

  it("fails on bad JSON from stdin naming stdin", async () => {
    const error = await usageFailure(readInput("@-", { stdin: Readable.from(["[1,"]) }));
    expect(error.message).toMatch(/^--input @- \(stdin\) is not valid JSON/);
  });

  it("reads byte chunks from stdin and fails on a chunk that is neither text nor bytes", async () => {
    const bytes = Readable.from([Buffer.from('{"account":'), new Uint8Array([34, 116, 34, 125])]);
    expect(await readInput("@-", { stdin: bytes })).toEqual({ account: "t" });
    const error = await usageFailure(readInput("@-", { stdin: Readable.from([1]) }));
    expect(error.message).toBe("--input @- could not read stdin.");
  });

  it("does not echo the input in a JSON error", async () => {
    const error = await usageFailure(readInput('{"token": secret123}', { stdin: untouchable }));
    expect(error.message).not.toContain("secret123");
    expect(error.message).toBe("--input is not valid JSON.");
  });

  it("does not echo digits from the input as a position", async () => {
    const error = await usageFailure(readInput("position 482931", { stdin: untouchable }));
    expect(error.message).toBe("--input is not valid JSON.");
  });

  it("fails when the JSON is not an object", async () => {
    const error = await usageFailure(readInput('["team"]'));
    expect(error.message).toBe("--input must be a JSON object.");
  });

  it("fails on an empty --input", async () => {
    const error = await usageFailure(readInput(""));
    expect(error.message).toBe("--input needs a value.");
  });
});
