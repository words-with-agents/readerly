// The only module that touches `process` and the clock. Everything else takes an `Io`.
import type { Io } from "./types.ts";

/** The real process boundary, read when called, never at import. */
export function processIo(): Io {
  return {
    env: process.env,
    stdout: process.stdout,
    stderr: process.stderr,
    stdin: process.stdin,
    now: () => Date.now(),
  };
}
