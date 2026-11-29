// Runs readerly's `acme check` example (test/golden/check.ts) the way one reader sees it, with fake streams and no
// process, so the same code runs in the browser and in test/site-demo.test.ts.
import { detect } from "../../../src/detect.ts";
import { resolveProfile } from "../../../src/profile.ts";
import type { Env, Io, StdinLike } from "../../../src/types.ts";
import { checkWith, findings as goldenFindings, type Finding } from "../../../test/golden/check.ts";

export type { Finding };

/** How a command is run: its environment, its flags, and whether its streams are a terminal. */
export interface Invocation {
  env: Env;
  argv: string[];
  /** stdout, stderr and stdin are a terminal; `| cat` in a command line turns this off. */
  tty: boolean;
}

/** One of the five readers the landing demo switches between. */
export interface ReaderDemo extends Invocation {
  id: string;
  label: string;
}

export const readers: readonly ReaderDemo[] = [
  { id: "terminal", label: "Terminal", env: {}, argv: [], tty: true },
  {
    id: "actions",
    label: "GitHub Actions",
    env: { CI: "true", GITHUB_ACTIONS: "true" },
    argv: [],
    tty: false,
  },
  { id: "agent", label: "Agent", env: { AI_AGENT: "claude-code" }, argv: [], tty: false },
  { id: "json", label: "JSON", env: {}, argv: ["--format", "json"], tty: false },
  { id: "jsonl", label: "JSONL", env: {}, argv: ["--format", "jsonl"], tty: false },
];

export interface Write {
  stream: "stdout" | "stderr";
  text: string;
}

/** What readerly decided before the command wrote anything. */
export interface Decision {
  reader: string;
  format: string;
  /** The signal that picked the reader, such as `AI_AGENT=claude-code`. */
  reason: string;
  /** Why the format came out as it did. */
  why: string;
}

export interface Run extends Decision {
  exitCode: number;
  writes: Write[];
}

export interface RunOptions {
  /** Answers a prompt with a line, or with undefined to close stdin. Closes stdin by default. */
  answer?: (prompt: string) => Promise<string | undefined> | string | undefined;
  /** Called on every write, before the command finishes. */
  onWrite?: (write: Write) => void;
  findings?: readonly Finding[];
}

/** The reader, format and reasons readerly picks for an invocation. */
export function decide(inv: Invocation): Decision {
  const detection = detect({
    env: inv.env,
    stdout: { isTTY: inv.tty, columns: 120 },
    stderr: { isTTY: inv.tty },
    stdin: { isTTY: inv.tty },
  });
  const profile = resolveProfile({ tool: "acme", argv: inv.argv, env: inv.env, detection });
  return {
    reader: detection.reader,
    format: profile.format,
    reason: detection.reason,
    why: profile.why.format,
  };
}

type Listener = (arg?: unknown) => void;

/** A stdin that readline can read, fed one line at a time. */
function lineStdin(isTTY: boolean): StdinLike & { push(line: string | undefined): void } {
  const listeners = new Map<string, Set<Listener>>();
  let ended = false;
  const emit = (event: string, arg?: unknown): void => {
    for (const listener of [...(listeners.get(event) ?? [])]) listener(arg);
  };
  const stdin = {
    isTTY,
    get readableEnded(): boolean {
      return ended;
    },
    on(event: string, listener: Listener) {
      listeners.set(event, (listeners.get(event) ?? new Set()).add(listener));
      return stdin;
    },
    removeListener(event: string, listener: Listener) {
      listeners.get(event)?.delete(listener);
      return stdin;
    },
    resume: () => stdin,
    pause: () => stdin,
    push(line: string | undefined): void {
      if (ended) return;
      if (line !== undefined) return emit("data", `${line}\n`);
      ended = true;
      emit("end");
      emit("close");
    },
  };
  return stdin;
}

/** Runs `acme check` as `inv` describes and records what it writes. */
export async function run(inv: Invocation, options: RunOptions = {}): Promise<Run> {
  const writes: Write[] = [];
  const stdin = lineStdin(inv.tty);
  const answer = options.answer ?? (() => undefined);
  const sink = (stream: Write["stream"]) => ({
    isTTY: inv.tty,
    columns: 120,
    write(text: string) {
      const write = { stream, text };
      writes.push(write);
      options.onWrite?.(write);
      // A question on stderr waits for a line; it comes after the write returns, as from a person.
      if (stream === "stderr" && text.startsWith("? "))
        void Promise.resolve()
          .then(() => answer(text))
          .then((line) => stdin.push(line));
      return true;
    },
  });
  const io: Io = {
    env: inv.env,
    stdout: sink("stdout"),
    stderr: sink("stderr"),
    stdin,
    now: () => 0,
  };
  const exitCode = await checkWith(options.findings ?? goldenFindings, inv.argv, io);
  return { ...decide(inv), exitCode, writes };
}

/** The writes of one stream, joined. */
export function streamText(writes: readonly Write[], stream: Write["stream"]): string {
  return writes
    .filter((w) => w.stream === stream)
    .map((w) => w.text)
    .join("");
}

/** The command line a reader's invocation stands for, such as `AI_AGENT=claude-code acme check | cat`. */
export function commandLine(inv: Invocation): string {
  const env = Object.entries(inv.env).map(([name, value]) => `${name}=${value}`);
  return [...env, "acme check", ...inv.argv].join(" ") + (inv.tty ? "" : " | cat");
}

const assignment = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/;

/** Splits a line on spaces, keeping quoted words whole. */
function words(line: string): string[] {
  return [...line.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3] ?? "");
}

/**
 * Reads a `run.sh` of the playground: `export NAME=value` lines set the environment of the lines after them, and each
 * `acme check` line is one run. `| cat` (or any pipe or redirect) takes the terminal away, as in a shell.
 */
export function parseScript(script: string): { line: string; invocation: Invocation }[] {
  const exported: Record<string, string> = {};
  const runs: { line: string; invocation: Invocation }[] = [];
  for (const raw of script.split("\n")) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const piped = /\s(\||>)/.test(line);
    const tokens = words(line.split(/\s(?:\||>)/)[0] ?? "");
    if (tokens[0] === "export") {
      for (const token of tokens.slice(1)) {
        const m = assignment.exec(token);
        if (m?.[1] !== undefined) exported[m[1]] = m[2] ?? "";
      }
      continue;
    }
    const env: Record<string, string> = { ...exported };
    while (tokens.length > 0) {
      const m = assignment.exec(tokens[0] ?? "");
      if (m?.[1] === undefined) break;
      env[m[1]] = m[2] ?? "";
      tokens.shift();
    }
    if (tokens[0] !== "acme" || tokens[1] !== "check") continue;
    runs.push({ line, invocation: { env, argv: tokens.slice(2), tty: !piped } });
  }
  return runs;
}
