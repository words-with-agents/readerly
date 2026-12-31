// The only module that touches `process` and the clock. Everything else takes an `Io`.
import type { Io } from "./types.ts";

/** The real process boundary, read when called, never at import. */
export function processIo(): Io {
  // Getters, so a caller that never reads stdin never opens it.
  return {
    get env() {
      return process.env;
    },
    get stdout() {
      return process.stdout;
    },
    get stderr() {
      return process.stderr;
    },
    get stdin() {
      return process.stdin;
    },
    now: () => Date.now(),
  };
}

/** The streams, env and clock from `partial`, each read from the process when it lacks one, on first use. */
export function resolveIo(partial: Partial<Io> = {}): Io {
  const real = processIo();
  return {
    get env() {
      return partial.env ?? real.env;
    },
    get stdout() {
      return partial.stdout ?? real.stdout;
    },
    get stderr() {
      return partial.stderr ?? real.stderr;
    },
    get stdin() {
      return partial.stdin ?? real.stdin;
    },
    now: () => partial.now?.() ?? real.now(),
  };
}

let util: typeof import("node:util") | undefined;

export function nodeUtil(): typeof import("node:util") {
  return (util ??= process.getBuiltinModule("node:util"));
}

// A flowing stdin can emit data or errors before a dynamic import resolves.
export function nodeReadline(): typeof import("node:readline") {
  return process.getBuiltinModule("node:readline");
}
