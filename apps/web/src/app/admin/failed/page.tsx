import Link from 'next/link';
import { AUDIT_ERROR_MESSAGES, AuditStepsSchema, type AuditErrorCode } from '@storelens/shared';
import { parseJsonColumnOr } from '@storelens/db';
import { Card, CardContent } from '@storelens/ui';
import { DeleteButton } from '@/components/admin/delete-button';
import { formatDate, loadFailedAudits, requireAdmin } from '@/lib/admin';

export const metadata = { title: 'Admin · Failed audits' };

export default async function AdminFailedPage() {
  // Defence in depth: the layout also checks, but layouts are not re-run on every
  // client navigation / RSC request, so each admin page guards itself.
  const admin = await requireAdmin();
  const owner = admin.role === 'superadmin';
  const { failed, byCode } = await loadFailedAudits();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {byCode.map((g) => (
          <Card key={g.errorCode ?? 'none'}>
            <CardContent className="p-3">
              <div className="font-mono text-xs text-muted-foreground">
                {g.errorCode ?? 'UNKNOWN'}
              </div>
              <div className="text-xl font-semibold tabular-nums">{g.count}</div>
              <div className="text-xs text-muted-foreground">last 30 days</div>
            </CardContent>
          </Card>
        ))}
        {byCode.length === 0 ? (
          <p className="text-sm text-muted-foreground">No failed audits in the last 30 days.</p>
        ) : null}
      </div>

      <div className="space-y-3">
        {failed.map((a) => {
          const steps = parseJsonColumnOr(AuditStepsSchema, a.steps, []);
          const failedStep = steps.find((s) => s.status === 'failed');
          const code = a.errorCode as AuditErrorCode | null;
          return (
            <Card key={a.id}>
              <CardContent className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{a.store.domain}</span>
                      <span className="rounded bg-destructive/10 px-1.5 py-0.5 font-mono text-xs text-destructive">
                        {a.errorCode ?? 'UNKNOWN'}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {formatDate(a.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {code ? AUDIT_ERROR_MESSAGES[code] : 'Unknown failure.'}
                    </p>
                    {a.errorMessage ? (
                      <p className="mt-1 break-all font-mono text-xs text-muted-foreground">
                        {a.errorMessage}
                      </p>
                    ) : null}
                    {failedStep ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Failed at step:{' '}
                        <span className="font-medium text-foreground">{failedStep.label}</span>
                      </p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 gap-3 text-sm">
                    <a
                      href={a.store.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary underline-offset-2 hover:underline"
                    >
                      Visit store
                    </a>
                    <Link
                      href={`/audits/${a.id}`}
                      className="text-primary underline-offset-2 hover:underline"
                    >
                      Progress page
                    </Link>
                    {owner ? (
                      <DeleteButton
                        url={`/api/admin/audits/${a.id}`}
                        what={`the failed audit of ${a.store.domain}`}
                        compact
                      />
                    ) : null}
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
