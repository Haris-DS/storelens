import Link from 'next/link';
import { Badge, TableScroller } from '@storelens/ui';
import { DeleteButton } from '@/components/admin/delete-button';
import { formatCents, formatDate, requireAdmin } from '@/lib/admin';
import { db } from '@/lib/db';

export const metadata = { title: 'Admin · Audits' };

const PAGE_SIZE = 50;
const TONE = {
  done: 'good',
  failed: 'bad',
  queued: 'neutral',
  crawling: 'info',
  analyzing: 'info',
  scoring: 'info',
} as const;

export default async function AdminAuditsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  // Defence in depth: the layout also checks, but layouts are not re-run on every
  // client navigation / RSC request, so each admin page guards itself.
  const admin = await requireAdmin();
  const owner = admin.role === 'superadmin';
  const { page: pageParam } = await searchParams;
  const page = Math.max(1, Number.parseInt(pageParam ?? '1', 10) || 1);
  const prisma = db();
  const [audits, total] = await Promise.all([
    prisma.audit.findMany({
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        store: { select: { domain: true, platform: true, themeName: true } },
        user: { select: { email: true } },
        _count: { select: { llmCalls: true } },
      },
    }),
    prisma.audit.count(),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div>
      <div className="overflow-hidden rounded-xl border border-border">
        <TableScroller label="Audits table" hintClassName="px-3 pb-3">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Created</th>
                <th className="px-3 py-2">Store</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2 text-right">Score</th>
                <th className="px-3 py-2 text-right">Duration</th>
                <th className="px-3 py-2 text-right">LLM cost</th>
                <th className="px-3 py-2 text-right">LLM calls</th>
                <th className="px-3 py-2">Owner</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {audits.map((a) => {
                const duration =
                  a.startedAt && a.finishedAt
                    ? Math.round((a.finishedAt.getTime() - a.startedAt.getTime()) / 1000)
                    : null;
                return (
                  <tr key={a.id} className="hover:bg-muted/30">
                    <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">
                      {formatDate(a.createdAt)}
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-medium">{a.store.domain}</div>
                      <div className="text-xs text-muted-foreground">
                        {a.store.platform}
                        {a.store.themeName ? ` · ${a.store.themeName}` : ''}
                        {a.isLimited ? ' · limited' : ''}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <Badge tone={TONE[a.status]}>{a.status}</Badge>
                      {a.errorCode ? (
                        <div className="mt-1 font-mono text-xs text-destructive">{a.errorCode}</div>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{a.overallScore ?? '—'}</td>
                    <td
                      className={`px-3 py-2 text-right tabular-nums ${duration !== null && duration > 180 ? 'text-destructive' : ''}`}
                    >
                      {duration !== null ? `${duration}s` : '—'}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatCents(a.llmCostCents)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{a._count.llmCalls}</td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">
                      {a.user?.email ?? 'anonymous'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right">
                      <Link
                        href={a.status === 'done' ? `/audits/${a.id}/report` : `/audits/${a.id}`}
                        className="text-primary underline-offset-2 hover:underline"
                      >
                        Open
                      </Link>
                      {owner ? (
                        <span className="ml-1 align-middle">
                          <DeleteButton
                            url={`/api/admin/audits/${a.id}`}
                            what={`the report for ${a.store.domain}`}
                            compact
                          />
                        </span>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
              {audits.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-3 py-8 text-center text-muted-foreground">
                    No audits yet.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </TableScroller>
      </div>
      {pages > 1 ? (
        <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
          <span>
            Page {page} of {pages} · {total} audits
          </span>
          <div className="flex gap-2">
            {page > 1 ? (
              <Link href={`/admin/audits?page=${page - 1}`} className="underline">
                Previous
              </Link>
            ) : null}
            {page < pages ? (
              <Link href={`/admin/audits?page=${page + 1}`} className="underline">
                Next
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
