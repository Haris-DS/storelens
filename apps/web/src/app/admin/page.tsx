import Link from 'next/link';
import { Card, CardContent } from '@storelens/ui';
import { formatCents, loadOverviewStats, requireAdmin } from '@/lib/admin';

export const metadata = { title: 'Admin' };

export default async function AdminOverviewPage() {
  // Defence in depth: the layout also checks, but layouts are not re-run on every
  // client navigation / RSC request, so each admin page guards itself.
  await requireAdmin();
  const s = await loadOverviewStats();
  const stats = [
    { label: 'Audits (7d)', value: String(s.last7), sub: `${s.total} all time` },
    {
      label: 'Success rate (7d)',
      value: s.successRate === null ? '—' : `${s.successRate}%`,
      sub: `${s.done7} done · ${s.failed7} failed`,
      tone: s.successRate !== null && s.successRate < 90 ? 'text-destructive' : '',
    },
    {
      label: 'Avg duration (7d)',
      value: s.avgSeconds === null ? '—' : `${Math.round(s.avgSeconds)}s`,
      sub: 'target < 180s',
      tone: s.avgSeconds !== null && s.avgSeconds > 180 ? 'text-destructive' : '',
    },
    {
      label: 'LLM cost (7d)',
      value: formatCents(s.llmCostCents7),
      sub: `avg ${formatCents(s.avgLlmCostCents)} / audit`,
    },
    { label: 'New leads', value: String(s.leadsNew), sub: 'awaiting contact' },
  ];

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
      {stats.map((st) => (
        <Card key={st.label}>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground">{st.label}</div>
            <div className={`mt-1 text-2xl font-semibold tabular-nums ${st.tone ?? ''}`}>
              {st.value}
            </div>
            <div className="mt-0.5 text-xs text-muted-foreground">{st.sub}</div>
          </CardContent>
        </Card>
      ))}
      <p className="text-xs text-muted-foreground sm:col-span-2 lg:col-span-5">
        Acceptance targets (PRD Phase 1): ≥ 90% of real Shopify audits succeed, each under 3
        minutes, LLM cost logged per audit. See{' '}
        <Link href="/admin/failed" className="underline">
          failed audits
        </Link>{' '}
        for error codes.
      </p>
    </div>
  );
}
