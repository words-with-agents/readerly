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

/** Turns anything thrown into a failure: a `FailureError` keeps its own, the rest are `runtime`. */
export function toFailure(error: unknown): Failure {
  if (error instanceof FailureError) return error.failure;
  return failure("runtime", error instanceof Error ? error.message : describe(error));
}

function describe(value: unknown): string {
  try {
    return String(value);
  } catch {
    return "Unknown error.";
  }
}
