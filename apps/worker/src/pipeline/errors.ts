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
