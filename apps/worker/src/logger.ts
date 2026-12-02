import pino, { type Logger } from 'pino';

const level = process.env.LOG_LEVEL ?? 'info';
const pretty = process.env.NODE_ENV !== 'production' && process.env.LOG_FORMAT !== 'json';

export const logger: Logger = pino({
  level,
  base: { service: 'storelens-worker' },
  redact: {
    paths: [
      '*.authorization',
      '*.apiKey',
      '*.password',
      'req.headers.authorization',
      // Public log sinks (GitHub Actions logs on a public repository): hide which stores are
      // audited, report/PDF links and email addresses.
      ...(process.env.LOG_REDACT === 'true'
        ? [
            'url',
            'storeUrl',
            'email',
            'notifyEmail',
            '*.url',
            '*.storeUrl',
            '*.email',
            '*.notifyEmail',
          ]
        : []),
    ],
    censor: '[redacted]',
  },
  ...(pretty
    ? {
        transport: {
          target: 'pino-pretty',
          options: { colorize: true, translateTime: 'HH:MM:ss.l', ignore: 'pid,hostname,service' },
        },
      }
    : {}),
});

/** Child logger bound to an audit for consistent structured fields. */
export function auditLogger(auditId: string, extra: Record<string, unknown> = {}): Logger {
  return logger.child({ auditId, ...extra });
}
