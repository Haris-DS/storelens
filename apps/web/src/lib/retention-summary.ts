import {
  ANON_RETENTION_DAYS,
  AUTH_EVENT_RETENTION_DAYS,
  type RetentionStatus,
} from '@storelens/shared';

export interface RetentionSummary {
  headline: string;
  /** Tailwind text colour class ('' = default). */
  tone: string;
  detail: string;
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Wording for the admin console's "Data clean-up" card. */
export function describeRetention(
  status: RetentionStatus | null,
  overdue: boolean,
): RetentionSummary {
  if (!status) {
    return {
      headline: 'Never ran',
      tone: 'text-destructive',
      detail: 'The worker runs it the next time it starts (at least once a day).',
    };
  }
  if (!status.ok) {
    return {
      headline: 'Last run failed',
      tone: 'text-destructive',
      detail: status.error ?? 'Unknown error.',
    };
  }
  const c = status.counts;
  if (status.mode === 'report') {
    return {
      headline: 'Report only: nothing is deleted',
      tone: 'text-warning',
      detail: c
        ? `Due for deletion: ${plural(c.expiredAudits, 'anonymous audit')} older than ` +
          `${ANON_RETENTION_DAYS} days (${c.expiredWithLeads} with a lead; leads are kept), ` +
          `${plural(c.orphanStores, 'store')} left with no audits, and ` +
          `${plural(c.oldAuthEvents, 'sign-in record')} older than ${AUTH_EVENT_RETENTION_DAYS} days. ` +
          'Deletion stays off until the owner approves it.'
        : 'No counts recorded.',
    };
  }
  return {
    headline: c ? `Deleted ${plural(c.deletedAudits, 'expired audit')}` : 'Ran',
    tone: overdue ? 'text-destructive' : '',
    detail: c
      ? `Anonymous audits are deleted ${ANON_RETENTION_DAYS} days after they ran ` +
        `(${c.expiredWithLeads} had a lead; leads are kept). Also removed: ` +
        `${plural(c.orphanStores, 'store')} with no audits and ` +
        `${plural(c.oldAuthEvents, 'sign-in record')} older than ${AUTH_EVENT_RETENTION_DAYS} days.`
      : '',
  };
}
