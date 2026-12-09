import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ArrowLeft,
  Boxes,
  Download,
  ExternalLink,
  History,
  Lightbulb,
  PackageX,
  Sparkles,
  Tag,
} from 'lucide-react';
import { diffCatalogs, isStaff, type CatalogChange, type CatalogSummary } from '@storelens/shared';
import { AppShell } from '@/components/app-shell';
import { money, pct } from '@/components/scans/format';
import { ProductTable } from '@/components/scans/product-table';
import { ScanActions } from '@/components/scans/scan-actions';
import { db } from '@/lib/db';
import { productsOf, summaryOf } from '@/lib/store-scans';
import { loadWorkspace } from '@/lib/workspace';

export const metadata: Metadata = { title: 'Store scan' };
export const dynamic = 'force-dynamic';

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-lg font-semibold tabular-nums">{value}</div>
      {hint ? <div className="text-[11px] text-muted-foreground">{hint}</div> : null}
    </div>
  );
}

function Bars({ rows }: { rows: Array<{ name: string; count: number }> }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  if (rows.length === 0) return <p className="text-xs text-muted-foreground">None listed.</p>;
  return (
    <ul className="space-y-1.5">
      {rows.map((r) => (
        <li key={r.name} className="flex items-center gap-2 text-xs">
          <span className="w-32 shrink-0 truncate text-muted-foreground" title={r.name}>
            {r.name}
          </span>
          <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
            <span
              className="block h-full rounded-full bg-primary"
              style={{ width: `${Math.max(2, (r.count / max) * 100)}%` }}
            />
          </span>
          <span className="w-10 shrink-0 text-right tabular-nums">{r.count}</span>
        </li>
      ))}
    </ul>
  );
}

/** Plain, factual takeaways from the public catalogue (no guesses about sales). */
function takeaways(s: CatalogSummary): string[] {
  const out: string[] = [];
  const n = s.productCount;
  if (n === 0) return out;
  const saleShare = s.discountedCount / n;
  if (saleShare >= 0.4)
    out.push(
      `${pct(saleShare)} of products show a "was" price — this store leans heavily on discounts (${pct(s.averageDiscount)} off on average).`,
    );
  else if (s.discountedCount === 0)
    out.push(
      'No product shows a compare-at ("was") price: the store competes without visible discounts.',
    );
  if (s.newLast30Days > 0)
    out.push(
      `${s.newLast30Days} products were published in the last 30 days — an active launch cadence.`,
    );
  else out.push('No products published in the last 30 days.');
  if (s.soldOutCount / n >= 0.15)
    out.push(
      `${pct(s.soldOutCount / n)} of products are sold out — possible stock gaps you could target.`,
    );
  if (s.singleImageCount / n >= 0.25)
    out.push(
      `${pct(s.singleImageCount / n)} of products have only one image — thin product pages.`,
    );
  if (s.price)
    out.push(
      `Typical price is ${money(s.price.median)} (range ${money(s.price.min)}–${money(s.price.max)}).`,
    );
  return out;
}

const CHANGE_GROUPS: Array<{ key: keyof ReturnType<typeof diffCatalogs>; label: string }> = [
  { key: 'added', label: 'New products' },
  { key: 'removed', label: 'Removed' },
  { key: 'priceDown', label: 'Price drops' },
  { key: 'priceUp', label: 'Price rises' },
  { key: 'saleStarted', label: 'Sales started' },
  { key: 'saleEnded', label: 'Sales ended' },
  { key: 'soldOut', label: 'Sold out' },
  { key: 'backInStock', label: 'Back in stock' },
];

function changeDetail(key: string, c: CatalogChange): string {
  if (key === 'priceUp' || key === 'priceDown')
    return `${money(c.before ?? 0)} → ${money(c.after ?? 0)}`;
  if (key === 'saleStarted') return `${money(c.after ?? 0)} (was ${money(c.before ?? 0)})`;
  if (key === 'added') return money(c.after ?? 0);
  if (key === 'removed') return money(c.before ?? 0);
  return '';
}

export default async function ScanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ws = await loadWorkspace(`/account/scans/${id}`);
  const prisma = db();
  const scan = await prisma.storeScan.findUnique({ where: { id } });
  if (!scan || scan.userId !== ws.user.id) notFound();
  const summary = summaryOf(scan.summary);
  const products = productsOf(scan.products);
  const [previous, history] = await Promise.all([
    prisma.storeScan.findFirst({
      where: { userId: ws.user.id, domain: scan.domain, scannedAt: { lt: scan.scannedAt } },
      orderBy: { scannedAt: 'desc' },
      select: { products: true, scannedAt: true },
    }),
    prisma.storeScan.findMany({
      where: { userId: ws.user.id, domain: scan.domain },
      orderBy: { scannedAt: 'desc' },
      select: { id: true, scannedAt: true, productCount: true },
    }),
  ]);
  const previousAt = previous?.scannedAt ?? scan.scannedAt;
  const diff = previous ? diffCatalogs(productsOf(previous.products), products) : null;
  const changeCount = diff ? CHANGE_GROUPS.reduce((n, g) => n + diff[g.key].length, 0) : 0;
  const when = (d: Date) => d.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

  return (
    <AppShell
      active="scans"
      name={ws.profile.name}
      email={ws.user.email}
      planLabel={ws.planLabel}
      isAdmin={isStaff(ws.user.role)}
      title={scan.domain}
      description={`Public catalogue scanned ${when(scan.scannedAt)}.`}
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/account/scans"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden /> All scans
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={scan.origin}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="btn-ghost inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-sm"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden /> Visit store
          </a>
          <a
            href={`/api/scans/${scan.id}/csv`}
            className="btn-ghost inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-sm"
          >
            <Download className="h-3.5 w-3.5" aria-hidden /> Export CSV
          </a>
          <ScanActions id={scan.id} origin={scan.origin} redirectOnDelete="/account/scans" />
        </div>
      </div>

      {scan.truncated ? (
        <p className="mb-5 rounded-2xl border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
          This store has more products than one scan reads (5,000), so the figures cover the first{' '}
          {scan.productCount.toLocaleString()}.
        </p>
      ) : null}

      {summary ? (
        <div className="space-y-6">
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat
              label="Products"
              value={summary.productCount.toLocaleString()}
              hint={`${summary.variantCount.toLocaleString()} variants · ${summary.collectionCount} collections`}
            />
            <Stat
              label="Median price"
              value={summary.price ? money(summary.price.median) : '—'}
              hint={
                summary.price
                  ? `${money(summary.price.min)} – ${money(summary.price.max)}, avg ${money(summary.price.average)}`
                  : undefined
              }
            />
            <Stat
              label="On sale"
              value={`${summary.discountedCount.toLocaleString()} (${pct(summary.productCount ? summary.discountedCount / summary.productCount : null)})`}
              hint={
                summary.averageDiscount !== null
                  ? `${pct(summary.averageDiscount)} off on average`
                  : 'No visible discounts'
              }
            />
            <Stat
              label="Sold out"
              value={summary.soldOutCount.toLocaleString()}
              hint={`${summary.newLast30Days} new in the last 30 days`}
            />
          </section>

          {takeaways(summary).length ? (
            <section className="rounded-2xl border border-primary/30 bg-primary/5 p-4">
              <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
                <Lightbulb className="h-4 w-4 text-primary" aria-hidden /> What the catalogue shows
              </h2>
              <ul className="space-y-1.5 text-sm">
                {takeaways(summary).map((t) => (
                  <li key={t}>• {t}</li>
                ))}
              </ul>
              <p className="mt-2 text-[11px] text-muted-foreground">
                Observed from public product data only. Sales volumes and revenue are not public.
              </p>
            </section>
          ) : null}

          <section className="glass rounded-2xl p-5">
            <h2 className="mb-3 flex items-center gap-1.5 font-semibold">
              <History className="h-4 w-4 text-primary" aria-hidden /> Changes since last scan
            </h2>
            {!diff ? (
              <p className="text-sm text-muted-foreground">
                This is the first scan of this store. Rescan in a few days to see new products,
                price changes, sales and stock changes.
              </p>
            ) : changeCount === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nothing changed since {when(previousAt)}.
              </p>
            ) : (
              <>
                <p className="mb-3 text-xs text-muted-foreground">
                  Compared with the scan of {when(previousAt)}.
                </p>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {CHANGE_GROUPS.filter((g) => diff[g.key].length > 0).map((g) => (
                    <div key={g.key}>
                      <h3 className="mb-1.5 text-sm font-semibold">
                        {g.label}{' '}
                        <span className="font-normal text-muted-foreground">
                          ({diff[g.key].length}
                          {diff[g.key].length === 50 ? '+' : ''})
                        </span>
                      </h3>
                      <ul className="space-y-1 text-xs">
                        {diff[g.key].slice(0, 8).map((c) => (
                          <li key={c.handle} className="flex justify-between gap-2">
                            <a
                              href={`${scan.origin}/products/${c.handle}`}
                              target="_blank"
                              rel="noopener noreferrer nofollow"
                              className="truncate hover:text-primary"
                            >
                              {c.title}
                            </a>
                            <span className="shrink-0 tabular-nums text-muted-foreground">
                              {changeDetail(g.key, c)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>

          <section className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <div className="glass rounded-2xl p-5">
              <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold">
                <Tag className="h-4 w-4 text-primary" aria-hidden /> Price bands
              </h2>
              <Bars rows={summary.priceBands.map((b) => ({ name: b.label, count: b.count }))} />
            </div>
            <div className="glass rounded-2xl p-5">
              <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold">
                <Boxes className="h-4 w-4 text-primary" aria-hidden /> Product types
              </h2>
              <Bars rows={summary.types} />
            </div>
            <div className="glass rounded-2xl p-5">
              <h2 className="mb-3 text-sm font-semibold">Vendors / brands</h2>
              <Bars rows={summary.vendors} />
            </div>
          </section>

          <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="glass rounded-2xl p-5">
              <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold">
                <PackageX className="h-4 w-4 text-primary" aria-hidden /> Biggest discounts
              </h2>
              {summary.topDiscounts.length === 0 ? (
                <p className="text-xs text-muted-foreground">No discounted products.</p>
              ) : (
                <ul className="space-y-1 text-xs">
                  {summary.topDiscounts.map((d) => (
                    <li key={d.handle} className="flex justify-between gap-2">
                      <a
                        href={`${scan.origin}/products/${d.handle}`}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="truncate hover:text-primary"
                      >
                        {d.title}
                      </a>
                      <span className="shrink-0 tabular-nums text-muted-foreground">
                        {money(d.price)} <s>{money(d.compareAt)}</s>{' '}
                        <b className="text-primary">−{pct(d.off)}</b>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="glass rounded-2xl p-5">
              <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold">
                <Sparkles className="h-4 w-4 text-primary" aria-hidden /> Newest products
              </h2>
              <ul className="space-y-1 text-xs">
                {summary.newest.map((p) => (
                  <li key={p.handle} className="flex justify-between gap-2">
                    <a
                      href={`${scan.origin}/products/${p.handle}`}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="truncate hover:text-primary"
                    >
                      {p.title}
                    </a>
                    <span className="shrink-0 text-muted-foreground">
                      {p.publishedAt.slice(0, 10)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="glass rounded-2xl p-5">
              <h2 className="mb-3 text-sm font-semibold">Top tags</h2>
              <div className="flex flex-wrap gap-1.5">
                {summary.tags.map((t) => (
                  <span key={t.name} className="rounded-full bg-muted px-2.5 py-1 text-xs">
                    {t.name} <span className="text-muted-foreground">{t.count}</span>
                  </span>
                ))}
                {summary.tags.length === 0 ? (
                  <span className="text-xs text-muted-foreground">No tags.</span>
                ) : null}
              </div>
            </div>
            <div className="glass rounded-2xl p-5">
              <h2 className="mb-3 text-sm font-semibold">Largest collections</h2>
              <ul className="space-y-1 text-xs">
                {summary.topCollections.map((c) => (
                  <li key={c.handle} className="flex justify-between gap-2">
                    <a
                      href={`${scan.origin}/collections/${c.handle}`}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="truncate hover:text-primary"
                    >
                      {c.title}
                    </a>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {c.productsCount ?? ''}
                    </span>
                  </li>
                ))}
                {summary.topCollections.length === 0 ? (
                  <li className="text-muted-foreground">No public collections.</li>
                ) : null}
              </ul>
            </div>
          </section>

          <section className="glass rounded-2xl p-5">
            <h2 className="mb-3 font-semibold">All products</h2>
            <ProductTable products={products} origin={scan.origin} />
          </section>

          {history.length > 1 ? (
            <section className="glass rounded-2xl p-5">
              <h2 className="mb-2 text-sm font-semibold">Scan history</h2>
              <ul className="space-y-1 text-xs">
                {history.map((h) => (
                  <li key={h.id}>
                    {h.id === scan.id ? (
                      <b>
                        {when(h.scannedAt)} · {h.productCount.toLocaleString()} products (this scan)
                      </b>
                    ) : (
                      <Link href={`/account/scans/${h.id}`} className="hover:text-primary">
                        {when(h.scannedAt)} · {h.productCount.toLocaleString()} products
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      ) : null}
    </AppShell>
  );
}
