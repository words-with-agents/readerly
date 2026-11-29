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
