import { Suspense } from 'react';
import { formatDate } from '@/lib/admin';
import { loadWorkerStatus, workerWarnings, type WorkerWarning } from '@/lib/health';

function when(iso: string | null): string {
  return iso ? formatDate(new Date(iso)) : 'never';
}

/** Likely cause of a failed GitHub dispatch, from its HTTP status. */
function dispatchHint(code: string | null): string {
  if (code === 'HTTP_401') return ' WORKER_DISPATCH_TOKEN is invalid or expired.';
  if (code === 'HTTP_403' || code === 'HTTP_404')
    return ' Check that WORKER_DISPATCH_TOKEN has "Actions: read and write" on WORKER_DISPATCH_REPO.';
  return '';
}

function warningText(warning: WorkerWarning): string {
  switch (warning.kind) {
    case 'dispatch_failing': {
      const times =
        warning.failures === 1 ? 'on the last attempt' : `${warning.failures} times in a row`;
      return (
        `Starting the worker failed ${times} (${warning.code ?? 'unknown error'}, ` +
        `${when(warning.lastFailureAt)}; last success: ${when(warning.lastSuccessAt)}).` +
        `${dispatchHint(warning.code)} Audits are not processed until a dispatch succeeds or ` +
        'the daily scheduled run starts.'
      );
    }
    case 'redis_unreachable':
      return 'The audit queue (Redis) did not answer: new audits cannot be queued.';
    case 'queue_backlog': {
      const jobs = `${warning.waiting} audit job${warning.waiting === 1 ? '' : 's'}`;
      const minutes = Math.round(warning.oldestWaitingSeconds / 60);
      return `${jobs} waiting, the oldest for ${minutes} min: the worker is not picking up jobs.`;
    }
    case 'stuck_audits': {
      const audits = warning.count === 1 ? '1 audit has' : `${warning.count} audits have`;
      const oldest = warning.oldestCreatedAt
        ? ` (oldest created ${formatDate(warning.oldestCreatedAt)})`
        : '';
      return `${audits} been queued for more than 10 minutes${oldest}.`;
    }
  }
}

async function WorkerStatusRow() {
  const view = await loadWorkerStatus();
  const warnings = workerWarnings(view);
  if (warnings.length > 0) {
    return (
      <div
        role="alert"
        className="rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm"
      >
        <div className="font-semibold text-destructive">Audit worker needs attention</div>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted-foreground">
          {warnings.map((w) => (
            <li key={w.kind}>{warningText(w)}</li>
          ))}
        </ul>
      </div>
    );
  }
  const dispatch = view.dispatchConfigured
    ? `last started ${when(view.dispatch?.lastSuccessAt ?? null)}`
    : 'on-demand start not configured';
  const waiting = view.backlog?.waiting ?? 0;
  return (
    <div className="rounded-2xl border border-border bg-card px-4 py-3 text-sm">
      <span className="font-medium">Audit worker</span>
      <span className="text-muted-foreground">
        {' '}
        · {dispatch} · {waiting} audit job{waiting === 1 ? '' : 's'} waiting
      </span>
    </div>
  );
}

/**
 * Worker status row for the admin overview (staff only: rendered under requireAdmin). Turns into
 * a warning when the last worker dispatch failed, Redis is down or audits wait > 10 minutes.
 * Streams in so a slow Redis never holds up the rest of the page.
 */
export function WorkerStatus() {
  return (
    <Suspense fallback={null}>
      <WorkerStatusRow />
    </Suspense>
  );
}
