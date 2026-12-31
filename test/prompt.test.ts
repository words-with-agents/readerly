import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { describe, expect, it } from "vite-plus/test";
import { FailureError } from "../src/envelope.ts";
import { resolveProfile } from "../src/profile.ts";
import { ask, canPrompt, confirm } from "../src/prompt.ts";
import type { Detection, Env, Io, Profile, StdinLike } from "../src/types.ts";

function detection(extra: Partial<Detection> & Pick<Detection, "reader">): Detection {
  return {
    reason: "test",
    stdout: { isTTY: true, columns: 120 },
    stderr: { isTTY: true },
    stdin: { isTTY: true },
    ...extra,
  };
}

function profile(argv: string[] = [], d: Detection = detection({ reader: "terminal" })): Profile {
  return resolveProfile({ tool: "acme", argv, detection: d, env: { TERM: "xterm-256color" } });
}

const terminal = profile();
const gemini = detection({
  reader: "agent",
  reason: "marker:GEMINI_CLI",
  agent: { id: "gemini-cli", strength: "strong" },
  stdout: { isTTY: true, columns: 120 },
  stderr: { isTTY: true },
  stdin: { isTTY: true },
});

const untouchable: StdinLike = new Proxy({} as StdinLike, {
  get() {
    throw new Error("stdin was touched");
  },
});

/** A TTY on both ends: each prompt written to stderr gets the next scripted answer on stdin. */
function tty(answers: string[], events: string[] = []): Partial<Io> & { events: string[] } {
  const stdin = Object.assign(new PassThrough(), { isTTY: true });
  return {
    events,
    env: {},
    stdin,
    stderr: {
      isTTY: true,
      write(chunk: string) {
        events.push(`stderr:${chunk}`);
        const answer = answers.shift();
        if (answer !== undefined) setImmediate(() => stdin.write(`${answer}\n`));
        else setImmediate(() => stdin.end());
        return true;
      },
    },
  };
}

const quiet: Partial<Io> = { env: {}, stdin: untouchable };

async function rejection(run: Promise<unknown>): Promise<FailureError> {
  const error = await run.then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
  expect(error).toBeInstanceOf(FailureError);
  return error as FailureError;
}

describe("canPrompt", () => {
  it("is true for a terminal reader with stdin and stderr TTYs", () => {
    expect(canPrompt(terminal.detection)).toBe(true);
  });

  it("is false with a stream off the TTY", () => {
    expect(canPrompt(detection({ reader: "terminal", stdin: { isTTY: false } }))).toBe(false);
    expect(canPrompt(detection({ reader: "terminal", stderr: { isTTY: false } }))).toBe(false);
  });

  it("is false for every reader but terminal, even on TTYs", () => {
    for (const reader of ["agent", "ci", "pipe"] as const) {
      expect(canPrompt(detection({ reader }))).toBe(false);
    }
  });

  it("leaves --no-input and a non-text format to profile.interactive", async () => {
    for (const argv of [["--no-input"], ["--json"]]) {
      const flagged = profile(argv);
      expect(flagged.interactive).toBe(false);
      const error = await rejection(
        ask({ name: "account", message: "Account", profile: flagged, io: quiet }),
      );
      expect(error.failure.kind).toBe("action_required");
    }
  });
});

describe("built-in prompt format gate", () => {
  it.each(["json", "jsonl", "agent"])("does not ask on a profile changed to %s", async (format) => {
    const io = tty(["from-prompt"]);
    const result = await ask({
      name: "account",
      message: "Account",
      profile: { ...terminal, format },
      default: "personal",
      io,
    });
    expect(result).toBe("personal");
    expect(io.events).toEqual([]);
  });

  it.each(["json", "jsonl", "agent"])(
    "does not confirm on a profile changed to %s",
    async (format) => {
      const io = tty(["yes"]);
      const result = await confirm({
        name: "apply",
        message: "Apply changes?",
        profile: { ...terminal, format },
        default: false,
        io,
      });
      expect(result).toBe(false);
      expect(io.events).toEqual([]);
    },
  );
});

describe("ask resolution order", () => {
  const base = {
    name: "account",
    message: "Account",
    flag: "--account",
    env: "ACME_ACCOUNT",
    default: "personal",
  };
  const env: Env = { ACME_ACCOUNT: "from-env" };

  it("takes the flag over --input, env, prompt and default", async () => {
    const io = tty(["from-prompt"]);
    io.env = env;
    const value = await ask({
      ...base,
      profile: terminal,
      value: "from-flag",
      input: { account: "from-input" },
      io,
    });
    expect(value).toBe("from-flag");
    expect(io.events).toEqual([]);
  });

  it("takes --input over env, prompt and default", async () => {
    const io = tty(["from-prompt"]);
    io.env = env;
    expect(await ask({ ...base, profile: terminal, input: { account: "from-input" }, io })).toBe(
      "from-input",
    );
    expect(io.events).toEqual([]);
  });

  it("takes env over prompt and default", async () => {
    const io = tty(["from-prompt"]);
    io.env = env;
    expect(await ask({ ...base, profile: terminal, input: {}, io })).toBe("from-env");
    expect(io.events).toEqual([]);
  });

  it("prompts over the default when it can", async () => {
    const onDefault: string[] = [];
    const value = await ask({
      ...base,
      profile: terminal,
      io: tty(["from-prompt"]),
      onDefault: (flag) => onDefault.push(String(flag)),
    });
    expect(value).toBe("from-prompt");
    expect(onDefault).toEqual([]);
  });

  it("uses the default and calls onDefault with the flag when it can't prompt", async () => {
    const onDefault: (string | undefined)[] = [];
    const value = await ask({
      ...base,
      profile: profile(["--no-input"]),
      io: quiet,
      onDefault: (flag) => onDefault.push(flag),
    });
    expect(value).toBe("personal");
    expect(onDefault).toEqual(["--account"]);
  });

  it("falls back to the default when stdin ends before an answer", async () => {
    const onDefault: (string | undefined)[] = [];
    const value = await ask({
      ...base,
      profile: terminal,
      io: tty([]),
      onDefault: (flag) => onDefault.push(flag),
    });
    expect(value).toBe("personal");
    expect(onDefault).toEqual(["--account"]);
  });

  it("rejects with action_required naming field, flag, env, choices and rerun", async () => {
    const error = await rejection(
      ask({
        name: "account",
        message: "Account",
        required: "Account is required.",
        code: "ACME_INPUT",
        flag: "--account",
        env: "ACME_ACCOUNT",
        choices: ["personal", "team"],
        rerun: "acme deploy --account <account>",
        profile: profile(["--no-input"]),
        io: quiet,
      }),
    );
    expect(error.failure.exitCode).toBe(2);
    expect(JSON.parse(JSON.stringify(error.failure))).toMatchObject({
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

describe("ask choices", () => {
  const spec = {
    name: "account",
    message: "Account",
    flag: "--account",
    env: "ACME_ACCOUNT",
    choices: ["personal", "team"],
    profile: terminal,
  };

  it("fails with usage naming the choices when a flag, input or env value isn't one", async () => {
    const cases = [
      { value: "other" },
      { input: { account: "other" } },
      { io: { env: { ACME_ACCOUNT: "other" }, stdin: untouchable } },
    ];
    for (const extra of cases) {
      const error = await rejection(ask({ io: quiet, ...spec, ...extra }));
      expect(error.failure.kind).toBe("usage");
      expect(error.message).toContain("personal, team");
    }
  });

  it("asks again until the answer is one of the choices", async () => {
    const io = tty(["other", "team"]);
    expect(await ask({ ...spec, io })).toBe("team");
    expect(io.events.filter((e) => e.startsWith("stderr:"))).toHaveLength(2);
  });
});

describe("the prompt", () => {
  it("calls flush before it writes anything", async () => {
    const events: string[] = [];
    const io = tty(["team"], events);
    await ask({
      name: "account",
      message: "Account",
      profile: terminal,
      flush: () => events.push("flush"),
      io,
    });
    expect(events).toEqual(["flush", "stderr:? Account: "]);
  });

  it("reads the answer from a TTY stdin and writes the question on stderr", async () => {
    const io = tty(["  team  "]);
    expect(await ask({ name: "account", message: "Account", profile: terminal, io })).toBe("team");
    expect(io.events).toEqual(["stderr:? Account: "]);
  });

  it("rejects with action_required when stdin ends without an answer", async () => {
    const error = await rejection(
      ask({
        name: "account",
        message: "Account",
        flag: "--account",
        profile: terminal,
        io: tty([]),
      }),
    );
    expect(error.failure.kind).toBe("action_required");
  });
});

describe("Gemini in a TTY", () => {
  const geminiProfile = profile([], gemini);

  it("can't prompt", () => {
    expect(canPrompt(geminiProfile.detection)).toBe(false);
  });

  it("rejects ask with action_required and never touches stdin", async () => {
    let flushed = false;
    const error = await rejection(
      ask({
        name: "account",
        message: "Account",
        flag: "--account",
        env: "ACME_ACCOUNT",
        profile: geminiProfile,
        flush: () => (flushed = true),
        io: quiet,
      }),
    );
    expect(error.failure).toMatchObject({
      kind: "action_required",
      exitCode: 2,
      missing: [{ field: "account", flag: "--account", env: "ACME_ACCOUNT" }],
    });
    expect(flushed).toBe(false);
  });

  it("rejects confirm the same way", async () => {
    const error = await rejection(
      confirm({ name: "fix", message: "Apply?", flag: "--fix", profile: geminiProfile, io: quiet }),
    );
    expect(error.failure.kind).toBe("action_required");
  });
});

describe("confirm", () => {
  const base = { name: "fix", message: "Apply 2 fixes?", flag: "--fix", env: "ACME_FIX" };

  it("takes the flag, then --input, then env, before --yes", async () => {
    const yesProfile = profile(["--yes"]);
    expect(await confirm({ ...base, profile: yesProfile, value: false, io: quiet })).toBe(false);
    expect(await confirm({ ...base, profile: yesProfile, input: { fix: false }, io: quiet })).toBe(
      false,
    );
    expect(
      await confirm({
        ...base,
        profile: yesProfile,
        io: { env: { ACME_FIX: "no" }, stdin: untouchable },
      }),
    ).toBe(false);
  });

  it("takes --yes before prompting", async () => {
    const io = tty(["n"]);
    expect(await confirm({ ...base, profile: profile(["--yes"]), io })).toBe(true);
    expect(io.events).toEqual([]);
  });

  it("prompts over the default, leaving the reason for the next line", async () => {
    const io = tty(["y"]);
    expect(
      await confirm({
        ...base,
        reason: "applies 2 safe fixes",
        default: false,
        profile: terminal,
        io,
      }),
    ).toBe(true);
    expect(io.events).toEqual(["stderr:? Apply 2 fixes? (y/N) "]);
  });

  it("falls back to the default when stdin ends before an answer", async () => {
    expect(await confirm({ ...base, default: true, profile: terminal, io: tty([]) })).toBe(true);
  });

  it("takes an empty answer as the default", async () => {
    expect(await confirm({ ...base, default: true, profile: terminal, io: tty([""]) })).toBe(true);
  });

  it("uses the default and calls onDefault when it can't prompt", async () => {
    const onDefault: (string | undefined)[] = [];
    const value = await confirm({
      ...base,
      default: false,
      profile: profile(["--no-input"]),
      io: quiet,
      onDefault: (flag) => onDefault.push(flag),
    });
    expect(value).toBe(false);
    expect(onDefault).toEqual(["--fix"]);
  });

  it("rejects with action_required without a value, --yes, prompt or default", async () => {
    const error = await rejection(
      confirm({ ...base, profile: profile(["--no-input"]), io: quiet, rerun: "acme check --fix" }),
    );
    expect(error.failure).toMatchObject({
      kind: "action_required",
      missing: [{ field: "fix", flag: "--fix", env: "ACME_FIX" }],
      rerun: "acme check --fix",
    });
  });

  it("fails with usage on a value that isn't yes or no", async () => {
    const error = await rejection(
      confirm({ ...base, profile: terminal, value: "maybe", io: quiet }),
    );
    expect(error.failure.kind).toBe("usage");
  });
});

describe("confirm with requireExact", () => {
  const base = {
    name: "confirm",
    message: "Delete the database?",
    flag: "--confirm",
    env: "ACME_CONFIRM",
    requireExact: "prod-db",
  };

  it("doesn't take --yes as enough", async () => {
    const error = await rejection(
      confirm({ ...base, profile: profile(["--yes", "--no-input"]), io: quiet }),
    );
    expect(error.failure.kind).toBe("action_required");
  });

  it("takes the exact name from the flag, --input or env", async () => {
    const p = profile(["--yes"]);
    expect(await confirm({ ...base, profile: p, value: "prod-db", io: quiet })).toBe(true);
    expect(await confirm({ ...base, profile: p, input: { confirm: "prod-db" }, io: quiet })).toBe(
      true,
    );
    expect(
      await confirm({
        ...base,
        profile: p,
        io: { env: { ACME_CONFIRM: "prod-db" }, stdin: untouchable },
      }),
    ).toBe(true);
  });

  it("fails with usage when the flag is true or another name", async () => {
    for (const value of [true, "prod"]) {
      const error = await rejection(confirm({ ...base, profile: terminal, value, io: quiet }));
      expect(error.failure.kind).toBe("usage");
      expect(error.message).toContain("prod-db");
    }
  });

  it("confirms only when the prompt answer is the exact name", async () => {
    const io = tty(["prod-db"]);
    expect(await confirm({ ...base, profile: profile(["--yes"]), io })).toBe(true);
    expect(io.events).toEqual(["stderr:? Delete the database? Type prod-db to confirm: "]);
    expect(await confirm({ ...base, profile: terminal, io: tty(["yes"]) })).toBe(false);
  });

  it("compares the typed answer literally, like a flag value", async () => {
    expect(await confirm({ ...base, profile: terminal, io: tty(["prod-db "]) })).toBe(false);
    const spaced = { ...base, requireExact: "prod-db " };
    expect(await confirm({ ...spaced, profile: terminal, io: tty(["prod-db "]) })).toBe(true);
  });
});

describe("prompt input edge cases", () => {
  const stderr = { isTTY: true, write: () => true };
  const typed = (text: string, end = false) => {
    const stdin = Object.assign(new PassThrough(), { isTTY: true });
    stdin.write(text);
    if (end) stdin.end();
    return stdin;
  };

  it("captures an immediate answer on flowing stdin", async () => {
    const stdin = typed("");
    stdin.resume();
    const io = { env: {}, stderr, stdin };
    const answer = ask({ name: "account", message: "Account", profile: terminal, io });
    stdin.end("team\n");
    expect(await answer).toBe("team");
  });

  it("handles a stdin error immediately after asking", async () => {
    const stdin = typed("");
    const io = { env: {}, stderr, stdin };
    const answer = ask({
      name: "account",
      message: "Account",
      profile: terminal,
      io,
      default: "a",
    });
    stdin.destroy(new Error("stdin read failed"));
    expect(await answer).toBe("a");
  });

  it("keeps lines typed ahead across a retry", async () => {
    const io = { env: {}, stderr, stdin: typed("maybe\ny\n") };
    expect(await confirm({ name: "fix", message: "Apply?", profile: terminal, io })).toBe(true);
  });

  it("keeps the answers typed ahead for the next prompt when stdin ends after them", async () => {
    const io = { env: {}, stderr, stdin: typed("first\nsecond\n", true) };
    const answers = [
      await ask({ name: "one", message: "One", profile: terminal, io }).catch(() => "none"),
      await ask({ name: "two", message: "Two", profile: terminal, io }).catch(() => "none"),
    ];
    expect(answers).toEqual(["first", "second"]);
  });

  it("ends a retry loop when stdin ends after an invalid answer", async () => {
    const io = { env: {}, stderr, stdin: typed("maybe\n", true) };
    const value = confirm({
      name: "fix",
      message: "Apply?",
      profile: terminal,
      io,
      default: false,
    });
    expect(await value).toBe(false);
  });

  it("does not wait on a stdin that already ended", async () => {
    const stdin = typed("", true);
    stdin.resume();
    await new Promise((resolve) => stdin.once("end", resolve));
    const io = { env: {}, stderr, stdin };
    expect(
      await ask({ name: "account", message: "Account", profile: terminal, io, default: "a" }),
    ).toBe("a");
  });

  it("treats a stdin without a stream interface as no answer", async () => {
    const stdin: StdinLike = { isTTY: true, async *[Symbol.asyncIterator]() {} };
    const io = { env: {}, stderr, stdin };
    expect(
      await ask({ name: "account", message: "Account", profile: terminal, io, default: "a" }),
    ).toBe("a");
  });

  it("does not wait on a stdin destroyed before the prompt", async () => {
    const stdin = typed("");
    stdin.destroy();
    const io = { env: {}, stderr, stdin };
    expect(
      await ask({ name: "account", message: "Account", profile: terminal, io, default: "a" }),
    ).toBe("a");
  });

  it("stops waiting when stdin is destroyed during the prompt", async () => {
    const stdin = typed("");
    const io = {
      env: {},
      stdin,
      stderr: { isTTY: true, write: () => (setImmediate(() => stdin.destroy()), true) },
    };
    expect(
      await ask({ name: "account", message: "Account", profile: terminal, io, default: "a" }),
    ).toBe("a");
  });

  it("treats an emitter that isn't a readable stream as no answer", async () => {
    const stdin = Object.assign(new EventEmitter(), {
      isTTY: true,
      async *[Symbol.asyncIterator]() {},
    }) as unknown as StdinLike;
    const io = { env: {}, stderr, stdin };
    expect(
      await ask({ name: "account", message: "Account", profile: terminal, io, default: "a" }),
    ).toBe("a");
  });

  it("treats a stdin error during the prompt as no answer", async () => {
    const stdin = typed("");
    const io = {
      env: {},
      stdin,
      stderr: {
        isTTY: true,
        write: () => (setImmediate(() => stdin.destroy(new Error("stdin read failed"))), true),
      },
    };
    expect(
      await ask({ name: "account", message: "Account", profile: terminal, io, default: "a" }),
    ).toBe("a");
  });

  it("keeps lines read past one answer for the next prompt", async () => {
    const stdin = typed("");
    let first = true;
    const io = {
      env: {},
      stdin,
      stderr: {
        isTTY: true,
        write: () => {
          if (first) setImmediate(() => stdin.write("personal\nteam\n"));
          first = false;
          return true;
        },
      },
    };
    expect(await ask({ name: "account", message: "Account", profile: terminal, io })).toBe(
      "personal",
    );
    expect(await ask({ name: "team", message: "Team", profile: terminal, io })).toBe("team");
  });

  it("fails with usage on an --input value that can't become a string", async () => {
    const value = { toString: null, valueOf: null };
    const error = await rejection(
      confirm({
        name: "fix",
        message: "Apply?",
        profile: terminal,
        input: { fix: value },
        io: quiet,
      }),
    );
    expect(error.failure.kind).toBe("usage");
    expect(error.failure.exitCode).toBe(2);
  });

  it("never confirms a requireExact prompt by a default of true", async () => {
    const spec = {
      name: "drop",
      message: "Drop prod?",
      flag: "--drop",
      requireExact: "prod",
      default: true,
    };
    for (const run of [
      confirm({ ...spec, profile: profile(["--no-input"]), io: quiet }),
      confirm({ ...spec, profile: terminal, io: { env: {}, stderr, stdin: typed("", true) } }),
    ]) {
      expect((await rejection(run)).failure.kind).toBe("action_required");
    }
  });

  it("reads only own properties of the --input object", async () => {
    const value = await ask({
      name: "constructor",
      message: "Constructor",
      env: "ACME_CONSTRUCTOR",
      input: {},
      profile: profile(["--no-input"]),
      io: { env: { ACME_CONSTRUCTOR: "from-env" }, stdin: untouchable },
    });
    expect(value).toBe("from-env");
  });
});
