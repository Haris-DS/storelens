import type { Metadata } from 'next';
import Link from 'next/link';
import { Binoculars, ChevronRight, ShieldCheck } from 'lucide-react';
import { isStaff } from '@storelens/shared';
import { AppShell } from '@/components/app-shell';
import { pct } from '@/components/scans/format';
import { ScanActions } from '@/components/scans/scan-actions';
import { ScanForm } from '@/components/scans/scan-form';
import { db } from '@/lib/db';
import { summaryOf } from '@/lib/store-scans';
import { loadWorkspace } from '@/lib/workspace';

export const metadata: Metadata = { title: 'Store scans' };
export const dynamic = 'force-dynamic';

/** Tracked stores: latest scan of each, newest first. */
export default async function ScansPage() {
  const ws = await loadWorkspace('/account/scans');
  const scans = await db().storeScan.findMany({
    where: { userId: ws.user.id },
    orderBy: { scannedAt: 'desc' },
    select: {
      id: true,
      domain: true,
      origin: true,
      productCount: true,
      truncated: true,
      summary: true,
      scannedAt: true,
    },
  });
  const stores = new Map<string, { latest: (typeof scans)[number]; count: number }>();
  for (const s of scans) {
    const e = stores.get(s.domain);
    if (e) e.count += 1;
    else stores.set(s.domain, { latest: s, count: 1 });
  }

  return (
    <AppShell
      active="scans"
      name={ws.profile.name}
      email={ws.user.email}
      planLabel={ws.planLabel}
      isAdmin={isStaff(ws.user.role)}
      title="Store scans"
      description="Scan any Shopify store — a competitor or your own — to see its full product catalogue, pricing, discounts, stock and new launches. Rescan later to see what changed."
    >
      <section className="glass rounded-2xl p-5 sm:p-6">
        <h2 className="mb-3 flex items-center gap-2 font-semibold">
          <Binoculars className="h-4 w-4 text-primary" aria-hidden /> Scan a store
        </h2>
        <ScanForm />
        <p className="mt-3 flex items-start gap-1.5 text-xs text-muted-foreground">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          Uses only the store’s public product feed (the same data any shopper sees), respects
          robots.txt and reads slowly. No sales, traffic or customer data — those are private to the
          store owner.
        </p>
      </section>

      <section className="mt-6 space-y-3">
        {stores.size === 0 ? (
          <p className="text-sm text-muted-foreground">
            No stores scanned yet. Try a competitor’s address above.
          </p>
        ) : (
          [...stores.values()].map(({ latest, count }) => {
            const sum = summaryOf(latest.summary);
            return (
              <div
                key={latest.domain}
                className="glass flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4"
              >
                <Link href={`/account/scans/${latest.id}`} className="group min-w-0 flex-1">
                  <div className="flex items-center gap-1 font-semibold group-hover:text-primary">
                    <span className="truncate">{latest.domain}</span>
                    <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {latest.productCount.toLocaleString()}
                    {latest.truncated ? '+' : ''} products
                    {sum
                      ? ` · ${sum.discountedCount} on sale (${pct(sum.averageDiscount)} avg off)`
                      : ''}
                    {sum ? ` · ${sum.newLast30Days} new in 30 days` : ''} · scanned{' '}
                    {latest.scannedAt.toISOString().slice(0, 16).replace('T', ' ')} UTC
                    {count > 1 ? ` · ${count} scans` : ''}
                  </div>
                </Link>
                <ScanActions id={latest.id} origin={latest.origin} />
              </div>
            );
          })
        )}
      </section>
    </AppShell>
  );
}
