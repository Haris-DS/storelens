import { isStaff } from '@storelens/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AlertTriangle, ArrowRight, Gauge, ListChecks, ScanSearch, Store } from 'lucide-react';
import { Badge } from '@storelens/ui';
import { AppShell } from '@/components/app-shell';
import { AuditForm } from '@/components/audit-form';
import { PlanSummary } from '@/components/account/plan-summary';
import { daysAgo } from '@/lib/dates';
import { db } from '@/lib/db';
import { isEnabled } from '@/lib/features';
import { loadWorkspace } from '@/lib/workspace';

export const metadata: Metadata = { title: 'Dashboard' };
export const dynamic = 'force-dynamic';

const STATUS_TONE = {
  done: 'good',
  failed: 'bad',
  queued: 'neutral',
  crawling: 'info',
  analyzing: 'info',
  scoring: 'info',
} as const;

const fmtDate = (d: Date) =>
  d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });

export default async function DashboardPage() {
  const ws = await loadWorkspace('/dashboard');
  const { user, overview } = ws;
  const historyDays = overview?.ent.limits.historyDays ?? null;
  const audits = await db().audit.findMany({
    where: {
      userId: user.id,
      // Plan history window (null = unlimited).
      ...(historyDays != null ? { createdAt: { gte: daysAgo(historyDays) } } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
    include: {
      store: { select: { domain: true, platform: true } },
      _count: {
        select: {
          findings: { where: { status: { in: ['fail', 'warning'] } } },
        },
      },
    },
  });

  const done = audits.filter((a) => a.status === 'done' && a.overallScore != null);
  const latestByStore = new Map<string, (typeof done)[number]>();
  for (const a of done)
    if (!latestByStore.has(a.store.domain)) latestByStore.set(a.store.domain, a);
  const latest = [...latestByStore.values()];
  const avgScore = latest.length
    ? Math.round(latest.reduce((s, a) => s + (a.overallScore ?? 0), 0) / latest.length)
    : null;
  const openIssues = latest.reduce((s, a) => s + a._count.findings, 0);
  const trend = done.slice(0, 10).reverse();
  const limit = overview?.ent.limits.auditsPerMonth ?? null;
  const used = overview?.usage.audits ?? 0;

  const kpis = [
    {
      icon: ScanSearch,
      label: 'Audits this period',
      value: String(used),
      sub:
        limit == null ? 'Unlimited on your plan' : `${Math.max(0, limit - used)} of ${limit} left`,
    },
    {
      icon: Gauge,
      label: 'Average score',
      value: avgScore == null ? '—' : String(avgScore),
      sub: latest.length
        ? `Latest audit of ${latest.length} store${latest.length > 1 ? 's' : ''}`
        : 'Run your first audit',
    },
    {
      icon: ListChecks,
      label: 'Issues to fix',
      value: String(openIssues),
      sub: 'Failing or warning checks, latest audits',
    },
    {
      icon: Store,
      label: 'Stores audited',
      value: String(latestByStore.size),
      sub:
        overview?.ent.limits.storesPerMonth == null
          ? 'No store limit'
          : `Plan allows ${overview.ent.limits.storesPerMonth} per period`,
    },
  ];

  return (
    <AppShell
      active="dashboard"
      name={ws.profile.name}
      email={user.email}
      planLabel={ws.planLabel}
      isAdmin={isStaff(user.role)}
      title={`Welcome${ws.profile.firstName ? `, ${ws.profile.firstName}` : ''}`}
      description="Your audits, scores and plan usage."
      actions={
        isEnabled('appShell') ? (
          <Link href="/app" className="btn-ghost rounded-full px-4 py-2 text-sm">
            Growth workspace (beta)
          </Link>
        ) : null
      }
    >
      {user.status === 'suspended' ? (
        <p className="mb-6 flex gap-3 rounded-2xl border border-destructive/40 bg-destructive/5 p-4 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden />
          Your account is suspended, so new audits are disabled. Please contact support.
        </p>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map(({ icon: Icon, label, value, sub }) => (
          <div key={label} className="glass rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {label}
              </span>
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-primary/15 text-primary">
                <Icon className="h-4 w-4" aria-hidden />
              </span>
            </div>
            <div className="mt-3 text-4xl font-bold tracking-tight tabular-nums">{value}</div>
            <div className="mt-1 text-xs text-muted-foreground">{sub}</div>
          </div>
        ))}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[1.4fr_1fr]">
        <section id="new-audit" className="glass scroll-mt-24 rounded-2xl p-5">
          <h2 className="text-lg font-semibold tracking-tight">Run an audit</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Enter a store URL. Re-run any time to measure progress.
          </p>
          <div className="mt-4">
            <AuditForm siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY} compact />
          </div>
          {trend.length > 1 ? (
            <div className="mt-6">
              <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Score history (last {trend.length} audits)
              </div>
              <div
                className="mt-3 flex h-28 items-end gap-2"
                role="img"
                aria-label={`Scores: ${trend.map((a) => a.overallScore).join(', ')}`}
              >
                {trend.map((a, i) => (
                  <div key={a.id} className="flex flex-1 flex-col items-center gap-1">
                    <span className="text-[10px] tabular-nums text-muted-foreground">
                      {a.overallScore}
                    </span>
                    <div
                      className={`w-full rounded-t-md ${i === trend.length - 1 ? 'bg-primary' : 'bg-primary/30'}`}
                      style={{ height: `${Math.max(6, a.overallScore ?? 0)}%` }}
                    />
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </section>
        {overview ? (
          <PlanSummary
            ent={overview.ent}
            usage={overview.usage}
            pendingRequest={overview.pendingRequest}
          />
        ) : null}
      </div>

      <section className="mt-6">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold tracking-tight">Your audits</h2>
          {historyDays != null ? (
            <span className="text-xs text-muted-foreground">
              Last {historyDays} days on your plan
            </span>
          ) : null}
        </div>
        <div className="glass mt-3 overflow-hidden rounded-2xl">
          {audits.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted-foreground">
              No audits yet. Enter your store URL above to run your first one.
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {audits.map((a) => (
                <li key={a.id}>
                  <Link
                    href={a.status === 'done' ? `/audits/${a.id}/report` : `/audits/${a.id}`}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-muted/40"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium">{a.store.domain}</div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {fmtDate(a.createdAt)}
                        {a.store.platform !== 'unknown' ? ` · ${a.store.platform}` : ''}
                        {a.status === 'done' ? ` · ${a._count.findings} to improve` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <Badge tone={STATUS_TONE[a.status]}>
                        {a.status === 'done'
                          ? 'Done'
                          : a.status === 'failed'
                            ? 'Failed'
                            : 'Running'}
                      </Badge>
                      {a.overallScore !== null ? (
                        <span className="w-10 text-right text-2xl font-bold tabular-nums">
                          {a.overallScore}
                        </span>
                      ) : null}
                      <ArrowRight className="h-4 w-4 text-muted-foreground" aria-hidden />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </AppShell>
  );
}
