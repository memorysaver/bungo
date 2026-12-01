/**
 * Exit codes shared by every command.
 *   0 ok (not necessarily "story finished")
 *   1 a check ran and failed
 *   2 bad arguments, format or configuration
 *   3 missing evidence, waiting on a person or on a run
 *   4 revision, lock or adoption conflict
 */
export type ExitCode = 0 | 1 | 2 | 3 | 4;

export class BungoError extends Error {
  readonly code: string;
  readonly exit: ExitCode;
  readonly details: unknown;

  constructor(code: string, message: string, exit: ExitCode, details?: unknown) {
    super(message);
    this.name = "BungoError";
    this.code = code;
    this.exit = exit;
    this.details = details;
  }
}

export function checkFailed(code: string, message: string, details?: unknown): BungoError {
  return new BungoError(code, message, 1, details);
}

export function configError(code: string, message: string, details?: unknown): BungoError {
  return new BungoError(code, message, 2, details);
}

export function notReady(code: string, message: string, details?: unknown): BungoError {
  return new BungoError(code, message, 3, details);
}

export function conflict(code: string, message: string, details?: unknown): BungoError {
  return new BungoError(code, message, 4, details);
}
