/**
 * Typed results for domain operations. Domain functions never throw for
 * business-rule violations: they return `err(...)` with a stable code that the
 * UI maps to an Italian message and the hub maps to an HTTP/WebSocket error.
 */
export type DomainErrorCode =
  | "INVALID_ARGUMENT"
  | "INVALID_TRANSITION"
  | "FORBIDDEN"
  | "MODULE_DISABLED"
  | "VERSION_CONFLICT"
  | "SOLD_OUT"
  | "INSUFFICIENT_PORTIONS"
  | "ALREADY_PAID"
  | "AMOUNT_EXCEEDS_DUE"
  | "BILL_NOT_SETTLED"
  | "BILL_CLOSED"
  | "NOT_FOUND";

export interface DomainError {
  readonly code: DomainErrorCode;
  readonly message: string;
  readonly details?: Readonly<Record<string, unknown>>;
}

export type Result<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: DomainError };

export function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

export function err<T = never>(
  code: DomainErrorCode,
  message: string,
  details?: Record<string, unknown>,
): Result<T> {
  return { ok: false, error: details ? { code, message, details } : { code, message } };
}

/** Optimistic concurrency: a command built on stale data gets a clear conflict. */
export function checkVersion(current: number, expected: number | undefined): Result<void> {
  if (expected !== undefined && expected !== current) {
    return err("VERSION_CONFLICT", "I dati sono cambiati nel frattempo: ricarica e riprova.", {
      current,
      expected,
    });
  }
  return ok(undefined);
}
