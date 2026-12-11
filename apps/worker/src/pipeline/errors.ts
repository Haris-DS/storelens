import { AUDIT_ERROR_MESSAGES, type AuditErrorCode } from '@storelens/shared';

/** A failure that ends the audit with a merchant-facing code and message. */
export class AuditError extends Error {
  override readonly name = 'AuditError';
  constructor(
    public readonly code: AuditErrorCode,
    /** Internal detail for logs/admin; the merchant sees AUDIT_ERROR_MESSAGES[code]. */
    public readonly detail?: string,
    options?: { cause?: unknown },
  ) {
    super(detail ?? AUDIT_ERROR_MESSAGES[code], options);
  }

  get merchantMessage(): string {
    return AUDIT_ERROR_MESSAGES[this.code];
  }
}

export function isAuditError(error: unknown): error is AuditError {
  return error instanceof AuditError;
}

/** Map any thrown value to an AuditError (unknown failures become INTERNAL). */
export function toAuditError(error: unknown): AuditError {
  if (isAuditError(error)) return error;
  if (error instanceof Error) {
    if (/timeout|timed out/i.test(error.message))
      return new AuditError('TIMEOUT', error.message, { cause: error });
    if (
      /Target page, context or browser has been closed|browser has disconnected|crashed/i.test(
        error.message,
      )
    ) {
      return new AuditError('BROWSER_CRASH', error.message, { cause: error });
    }
    return new AuditError('INTERNAL', `${error.name}: ${error.message}`, { cause: error });
  }
  return new AuditError('INTERNAL', String(error));
}

/**
 * Failures on our side or in transit that a second run may not hit: a slow store or worker, a
 * browser crash, an unexpected error (ADR-016). Merchant-side outcomes (bot wall, password page,
 * robots.txt…) would only fail again.
 */
export const RETRYABLE_AUDIT_ERRORS: ReadonlySet<AuditErrorCode> = new Set([
  'TIMEOUT',
  'BROWSER_CRASH',
  'INTERNAL',
]);

/**
 * Thrown to BullMQ after a transient failure: the audit is back in line (or never left it) and
 * BullMQ runs the job again after its backoff. The pipeline has already logged and reported the
 * failure, so the worker does not report it again.
 */
export class AuditRetryError extends Error {
  override readonly name = 'AuditRetryError';
  constructor(public readonly code: AuditErrorCode) {
    super(`Transient audit failure (${code}); BullMQ will retry the job`);
  }
}
