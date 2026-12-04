import type { Failure, FailureKind, Missing, Status } from "./types.ts";

/** Optional parts of a failure beyond its kind and message. */
export interface FailureExtra extends Omit<Failure["error"], "message"> {
  schema?: string;
  status?: Status;
  exitCode?: number;
  missing?: Missing[];
  rerun?: string;
}

/** Builds a failure; `usage` and `action_required` exit 2, the rest exit 1. */
export function failure(kind: FailureKind, message: string, extra: FailureExtra = {}): Failure {
  const { schema, status, exitCode, missing, rerun, ...error } = extra;
  const changeInvocation = kind === "usage" || kind === "action_required";
  return {
    ...(schema === undefined ? {} : { schema }),
    kind,
    status: status ?? (kind === "action_required" ? "action_required" : "failed"),
    exitCode: exitCode ?? (changeInvocation ? 2 : 1),
    error: { ...error, message },
    ...(missing === undefined ? {} : { missing }),
    ...(rerun === undefined ? {} : { rerun }),
  };
}

/** An error that carries a ready-to-render failure. */
export class FailureError extends Error {
  readonly failure: Failure;

  constructor(failure: Failure) {
    super(failure.error.message);
    this.name = "FailureError";
    this.failure = failure;
  }
}

/** Exit codes: 0 ok, 1 failed, 2 change the invocation (usage and action_required). */
export const exitCodes: { readonly ok: 0; readonly failed: 1; readonly usage: 2 } = {
  ok: 0,
  failed: 1,
  usage: 2,
} as const;

/** A failure that names the inputs the command needed and how to pass them; exits 2. */
export function actionRequired(
  message: string,
  missing: Missing[],
  extra: Omit<FailureExtra, "missing" | "status" | "exitCode"> = {},
): FailureError {
  // Spread first, so an `extra` typed wider than the Omit can't change the status or exit code.
  return new FailureError(
    failure("action_required", message, {
      ...extra,
      missing,
      status: "action_required",
      exitCode: exitCodes.usage,
    }),
  );
}

/**
 * Turns anything thrown into a failure: a `FailureError` keeps its own, the rest are `runtime`.
 * An error with guidance keeps it, read by shape: a nostics `Diagnostic` gives `code`, `fix`, `docs`
 * and its first source as `file`; an evlog `EvlogError` gives `code`, `why`, `fix` and `link` as `docs`.
 */
export function toFailure(error: unknown): Failure {
  if (error instanceof FailureError) return error.failure;
  if (!(error instanceof Error)) return failure("runtime", describe(error));
  return failure("runtime", error.message, guidance(error));
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

/** The `code`, `why`, `fix`, `docs` and `file` an error carries, without depending on nostics or evlog. */
function guidance(error: Error): Omit<Failure["error"], "message"> {
  const field = (key: string): unknown => {
    try {
      return Reflect.get(error, key);
    } catch {
      // A throwing getter is guidance the error doesn't have, not a second failure.
      return undefined;
    }
  };
  const code = text(field("code"));
  // nostics' `why` is an alias of `message`, so only a separate one adds anything.
  const why = text(field("why"));
  const fix = text(field("fix"));
  const docs = text(field("docs")) ?? text(field("link"));
  const sources = field("sources");
  const file = Array.isArray(sources) ? text(sources[0]) : undefined;
  return {
    ...(code === undefined ? {} : { code }),
    ...(why === undefined || why === error.message ? {} : { why }),
    ...(fix === undefined ? {} : { fix }),
    ...(docs === undefined ? {} : { docs }),
    ...(file === undefined ? {} : { file }),
  };
}

function describe(value: unknown): string {
  try {
    return String(value);
  } catch {
    // A thrown value whose toString throws still has to become a failure.
    return "Unknown error.";
  }
}
