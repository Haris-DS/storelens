import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Badge, Card, CardContent, Container, buttonVariants } from '@storelens/ui';
import { AuditForm } from '@/components/audit-form';
import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { isEnabled } from '@/lib/features';

export const metadata: Metadata = { title: 'My audits' };
export const dynamic = 'force-dynamic';

const STATUS_TONE = {
  done: 'good',
  failed: 'bad',
  queued: 'neutral',
  crawling: 'info',
  analyzing: 'info',
  scoring: 'info',
} as const;

export default async function DashboardPage() {
  const user = await currentUser();
  if (!user) redirect('/login?next=/dashboard');

  const audits = await db().audit.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: 'desc' },
    take: 50,
    include: {
      store: { select: { domain: true, platform: true } },
      _count: { select: { findings: { where: { status: { in: ['fail', 'warning'] } } } } },
    },
  });

  return (
    <Container className="py-10">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">My audits</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Signed in as {user.email}. Re-run an audit any time to see your progress.
          </p>
          {isEnabled('appShell') ? (
            <Link
              href="/app"
              className={`${buttonVariants({ variant: 'outline', size: 'sm' })} mt-3`}
            >
              Open growth workspace (beta)
            </Link>
          ) : null}
        </div>
        <div className="w-full max-w-md">
          <AuditForm siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY} compact />
        </div>
      </div>

      <div className="mt-8 space-y-3">
        {audits.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center text-sm text-muted-foreground">
              No audits yet. Enter your store URL above to run your first one.
            </CardContent>
          </Card>
        ) : (
          audits.map((a) => (
            <Link
              key={a.id}
              href={a.status === 'done' ? `/audits/${a.id}/report` : `/audits/${a.id}`}
              className="block"
            >
              <Card className="transition-colors hover:bg-muted/40">
                <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{a.store.domain}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {a.createdAt.toLocaleDateString('en-US', {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      })}
                      {a.store.platform !== 'unknown' ? ` · ${a.store.platform}` : ''}
                      {a.status === 'done' ? ` · ${a._count.findings} to improve` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <Badge tone={STATUS_TONE[a.status]}>
                      {a.status === 'done' ? 'Done' : a.status === 'failed' ? 'Failed' : 'Running'}
                    </Badge>
                    {a.overallScore !== null ? (
                      <span className="text-2xl font-semibold tabular-nums">{a.overallScore}</span>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))
        )}
      </div>
    </Container>
  );
}
