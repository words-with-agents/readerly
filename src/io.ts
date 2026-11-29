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
