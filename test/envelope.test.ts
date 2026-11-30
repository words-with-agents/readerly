import { defineDiagnostics } from "nostics";
import { describe, expect, it } from "vite-plus/test";
import { FailureError, actionRequired, exitCodes, failure, toFailure } from "../src/envelope.ts";

describe("exitCodes", () => {
  it("is 0 ok, 1 failed, 2 change the invocation", () => {
    expect(exitCodes).toEqual({ ok: 0, failed: 1, usage: 2 });
  });

  it("matches the exit codes failure picks", () => {
    expect(failure("runtime", "x").exitCode).toBe(exitCodes.failed);
    expect(failure("config", "x").exitCode).toBe(exitCodes.failed);
    expect(failure("usage", "x").exitCode).toBe(exitCodes.usage);
    expect(failure("action_required", "x").exitCode).toBe(exitCodes.usage);
  });
});

describe("actionRequired", () => {
  it("keeps its status and exit code against a wider extra", () => {
    const extra = { code: "X1", status: "failed" as const, exitCode: 7 };
    const { failure: f } = actionRequired("Account is required.", [], extra);
    expect(f.status).toBe("action_required");
    expect(f.exitCode).toBe(2);
    expect(f.error.code).toBe("X1");
  });

  it("is a FailureError of kind action_required that exits 2", () => {
    const error = actionRequired("Account is required.", [{ field: "account" }]);
    expect(error).toBeInstanceOf(FailureError);
    expect(error.message).toBe("Account is required.");
    expect(error.failure).toMatchObject({
      kind: "action_required",
      status: "action_required",
      exitCode: 2,
      missing: [{ field: "account" }],
    });
  });

  it("serializes to ViteHub's shape for the acme deploy example", () => {
    const error = actionRequired(
      "Account is required.",
      [{ field: "account", flag: "--account", env: "ACME_ACCOUNT", choices: ["personal", "team"] }],
      { code: "ACME_INPUT", rerun: "acme deploy --account <account>" },
    );
    const json = JSON.parse(JSON.stringify(error.failure));
    expect(json).toMatchObject({
      status: "action_required",
      error: { code: "ACME_INPUT", message: "Account is required." },
      missing: [
        {
          field: "account",
          flag: "--account",
          env: "ACME_ACCOUNT",
          choices: ["personal", "team"],
        },
      ],
      rerun: "acme deploy --account <account>",
    });
  });
});

describe("toFailure", () => {
  it("still gives a failure for a value that can't become a string", () => {
    const f = toFailure(Object.create(null));
    expect(f.kind).toBe("runtime");
    expect(f.error.message).toBe("Unknown error.");
  });

  it("keeps a FailureError's failure", () => {
    const original = failure("config", "No config found.", { fix: "Run acme init." });
    expect(toFailure(new FailureError(original))).toBe(original);
  });

  it("turns any other Error into a runtime failure that exits 1", () => {
    expect(toFailure(new TypeError("boom"))).toEqual({
      kind: "runtime",
      status: "failed",
      exitCode: 1,
      error: { message: "boom" },
    });
  });

  it("uses String() for a thrown non-Error", () => {
    expect(toFailure("plain").error.message).toBe("plain");
    expect(toFailure(42).error.message).toBe("42");
    expect(toFailure(undefined).error.message).toBe("undefined");
  });

  it("keeps a nostics diagnostic's code, fix, docs and first source", () => {
    const diagnostics = defineDiagnostics({
      docsBase: "https://example.com/errors",
      codes: { ACME_E001: { why: "Config is missing.", fix: "Run acme init." } },
    });
    const error = diagnostics.ACME_E001({ sources: ["acme.config.ts:3:1", "src/app.ts:1:1"] });
    expect(toFailure(error)).toEqual({
      kind: "runtime",
      status: "failed",
      exitCode: 1,
      error: {
        code: "ACME_E001",
        message: "Config is missing.",
        fix: "Run acme init.",
        docs: "https://example.com/errors/acme_e001",
        file: "acme.config.ts:3:1",
      },
    });
  });

  it("keeps an evlog error's code, why, fix and link", () => {
    // The fields of evlog's EvlogError, without depending on evlog.
    const error = Object.assign(new Error("Failed to sync repository"), {
      code: "GITHUB_RATE_LIMIT",
      status: 503,
      why: "GitHub API rate limit exceeded",
      fix: "Wait 1 hour or use a different token",
      link: "https://docs.github.com/en/rest/rate-limit",
    });
    expect(toFailure(error).error).toEqual({
      code: "GITHUB_RATE_LIMIT",
      message: "Failed to sync repository",
      why: "GitHub API rate limit exceeded",
      fix: "Wait 1 hour or use a different token",
      docs: "https://docs.github.com/en/rest/rate-limit",
    });
  });

  it("ignores guidance fields that are not text", () => {
    const error = Object.assign(new Error("boom"), { code: 42, fix: "", sources: [7] });
    expect(toFailure(error).error).toEqual({ message: "boom" });
  });
});
