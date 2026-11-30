import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { Badge, Card, CardContent, buttonVariants } from '@storelens/ui';
import { DashboardHeader } from '@/components/app/page-header';
import { loadDashboardStore } from '@/lib/analytics';
import { db } from '@/lib/db';

export const metadata: Metadata = { title: 'Theme Audit' };
export const dynamic = 'force-dynamic';

/**
 * Theme Audit: the store's audit history linking to the existing report pages (the audit
 * engine and report are unchanged; this is navigation only).
 */
export default async function ThemeAuditPage({ params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  const lookup = await loadDashboardStore(storeId);
  if (!lookup.ok) notFound();
  const { store } = lookup;
  const scope = store.auditScope;
  const audits =
    scope === 'none'
      ? []
      : await db().audit.findMany({
          where: {
            storeId: store.id,
            kind: 'standard',
            ...(scope === 'all' ? {} : { userId: scope.userId }),
          },
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: { id: true, status: true, overallScore: true, createdAt: true },
        });

  return (
    <>
      <DashboardHeader
        title="Theme Audit"
        description="Every conversion audit of this store. Open one for evidence, scores and fix steps."
      />
      {audits.length === 0 ? (
        <Card>
          <CardContent className="space-y-3 p-8 text-center">
            <p className="text-sm text-muted-foreground">
              {store.isDemo
                ? 'The sample store has no audits. Audit your own store — it is free and takes about 2 minutes.'
                : 'No audits for this store yet.'}
            </p>
            <Link href="/" className={buttonVariants({ size: 'sm' })}>
              Run a free audit <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-3">
          {audits.map((a) => (
            <li key={a.id}>
              <Link
                href={a.status === 'done' ? `/audits/${a.id}/report` : `/audits/${a.id}`}
                className="block"
              >
                <Card className="transition-colors hover:bg-muted/40">
                  <CardContent className="flex items-center justify-between gap-3 p-4">
                    <div className="text-sm">
                      {a.createdAt.toLocaleDateString('en-US', {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      })}
                    </div>
                    <div className="flex items-center gap-3">
                      <Badge
                        tone={a.status === 'done' ? 'good' : a.status === 'failed' ? 'bad' : 'info'}
                      >
                        {a.status === 'done'
                          ? 'Done'
                          : a.status === 'failed'
                            ? 'Failed'
                            : 'Running'}
                      </Badge>
                      {a.overallScore != null ? (
                        <span className="text-xl font-semibold tabular-nums">{a.overallScore}</span>
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
