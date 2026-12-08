import Link from 'next/link';
import { BUDGET_RANGE_LABELS, LEAD_STATUSES, type BudgetRange } from '@storelens/shared';
import { Card, CardContent } from '@storelens/ui';
import { formatDate, requireAdmin } from '@/lib/admin';
import { db } from '@/lib/db';
import { DeleteButton } from '@/components/admin/delete-button';
import { LeadStatusSelect } from './status-select';

export const metadata = { title: 'Admin · Leads' };

export default async function AdminLeadsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  // Defence in depth: the layout also checks, but layouts are not re-run on every
  // client navigation / RSC request, so each admin page guards itself.
  const admin = await requireAdmin();
  const owner = admin.role === 'superadmin';
  const { status } = await searchParams;
  const filter = LEAD_STATUSES.includes(status as (typeof LEAD_STATUSES)[number])
    ? (status as (typeof LEAD_STATUSES)[number])
    : undefined;
  const leads = await db().lead.findMany({
    where: filter ? { status: filter } : undefined,
    orderBy: { createdAt: 'desc' },
    take: 200,
    include: {
      audit: { select: { id: true, overallScore: true, store: { select: { domain: true } } } },
    },
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 text-sm">
        <Link
          href="/admin/leads"
          className={`rounded-full border px-3 py-1 ${!filter ? 'border-primary bg-primary/10 text-primary' : 'border-border'}`}
        >
          All
        </Link>
        {LEAD_STATUSES.map((s) => (
          <Link
            key={s}
            href={`/admin/leads?status=${s}`}
            className={`rounded-full border px-3 py-1 capitalize ${filter === s ? 'border-primary bg-primary/10 text-primary' : 'border-border'}`}
          >
            {s}
          </Link>
        ))}
      </div>
      {leads.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No leads{filter ? ` with status “${filter}”` : ''} yet.
        </p>
      ) : null}
      {leads.map((lead) => (
        <Card key={lead.id}>
          <CardContent className="p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{lead.name}</span>
                  <a
                    href={`mailto:${lead.email}`}
                    className="text-sm text-primary underline-offset-2 hover:underline"
                  >
                    {lead.email}
                  </a>
                  {lead.phone ? (
                    <span className="text-sm text-muted-foreground">{lead.phone}</span>
                  ) : null}
                  <span className="text-xs text-muted-foreground">
                    {formatDate(lead.createdAt)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                  {lead.budgetRange ? (
                    <span>
                      Budget:{' '}
                      {BUDGET_RANGE_LABELS[lead.budgetRange as BudgetRange] ?? lead.budgetRange}
                    </span>
                  ) : null}
                  <span>Source: {lead.source}</span>
                  {lead.audit ? (
                    <span>
                      Store: {lead.audit.store.domain}
                      {lead.audit.overallScore !== null
                        ? ` (score ${lead.audit.overallScore})`
                        : ''}{' '}
                      ·{' '}
                      <Link
                        href={`/audits/${lead.audit.id}/report`}
                        className="text-primary underline-offset-2 hover:underline"
                      >
                        report
                      </Link>
                    </span>
                  ) : null}
                  {!lead.notifiedAt ? (
                    <span className="text-warning-foreground">admin email not sent</span>
                  ) : null}
                </div>
                {lead.message ? (
                  <p className="whitespace-pre-wrap text-sm">{lead.message}</p>
                ) : null}
              </div>
              <div className="flex items-center gap-2">
                <LeadStatusSelect leadId={lead.id} status={lead.status} />
                {owner ? (
                  <DeleteButton
                    url={`/api/admin/leads/${lead.id}`}
                    what={`the lead from ${lead.email}`}
                    compact
                  />
                ) : null}
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
