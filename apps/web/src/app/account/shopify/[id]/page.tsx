import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ExternalLink, ShieldCheck } from 'lucide-react';
import { MARKET_PLAYBOOKS, MARKET_REGIONS } from '@storelens/analytics/markets';
import { isStaff, isSuperAdmin, settingsFindings } from '@storelens/shared';
import { cn } from '@storelens/ui';
import { AppShell } from '@/components/app-shell';
import { ConnectionActions } from '@/components/shopify/connection-actions';
import { PixelsForm } from '@/components/shopify/pixels-form';
import { StoreInsightsPanel } from '@/components/shopify/store-insights';
import { StorePerformance } from '@/components/shopify/store-performance';
import { db } from '@/lib/db';
import { usdRatesFor } from '@/lib/fx';
import { pixelsOf, settingsOf, snapshotOf } from '@/lib/shopify';
import { loadWorkspace } from '@/lib/workspace';

export const metadata: Metadata = { title: 'Store control centre' };
export const dynamic = 'force-dynamic';

const SEV = {
  high: 'bg-destructive/15 text-destructive',
  medium: 'bg-warning/15 text-warning-foreground dark:text-warning',
  low: 'bg-muted text-muted-foreground',
};

const ADMIN_LINKS: Array<[string, string]> = [
  ['themes/current/editor', 'Theme editor'],
  ['settings/payments', 'Payments'],
  ['settings/markets', 'Markets'],
  ['settings/shipping', 'Shipping & delivery'],
  ['settings/checkout', 'Checkout'],
  ['settings/customer_events', 'Customer events (pixels)'],
];

/** One connected store: performance, settings health for the target market, pixels, admin links. */
export default async function StoreControlPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ market?: string }>;
}) {
  const { id } = await params;
  const ws = await loadWorkspace(`/account/shopify/${id}`);
  const c = await db().shopifyConnection.findUnique({ where: { id } });
  if (!c || (c.userId !== ws.user.id && !isSuperAdmin(ws.user.role))) notFound();
  const { market: q } = await searchParams;

  // Target market: ?market= override, else the most recent audit of this store that chose one.
  const host = (c.primaryDomain ?? '').replace(/^www\./, '');
  const lastAudit = host
    ? await db().audit.findFirst({
        where: { userId: c.userId, targetMarket: { not: null }, store: { domain: host } },
        orderBy: { createdAt: 'desc' },
        select: { targetMarket: true },
      })
    : null;
  const market =
    q && MARKET_PLAYBOOKS[q.toUpperCase()] ? q.toUpperCase() : (lastAudit?.targetMarket ?? null);
  const settings = settingsOf(c.settings);
  const findings = settings
    ? settingsFindings({
        targetMarket: market,
        currency: settings.currency,
        presentmentCurrencies: settings.presentmentCurrencies,
        shipsToCountries: settings.shipsToCountries,
        taxesIncluded: settings.taxesIncluded,
        wallets: settings.wallets,
      })
    : [];
  const snap = snapshotOf(c.snapshot);
  // Performance is shown in US dollars (ADR-017); rates are fetched only for other currencies.
  const rates = await usdRatesFor(snap?.currency);
  const pixels = pixelsOf(c.pixels);
  const canPixels = /(^|,)\s*write_script_tags\s*(,|$)/.test(c.scopes);

  return (
    <AppShell
      active="stores"
      name={ws.profile.name}
      email={ws.user.email}
      planLabel={ws.planLabel}
      isAdmin={isStaff(ws.user.role)}
      title={c.shopName ?? c.shopDomain}
      description={`${c.primaryDomain ?? c.shopDomain}${c.planName ? ` · Shopify ${c.planName}` : ''}${c.themeName ? ` · Theme: ${c.themeName}` : ''}`}
      actions={<ConnectionActions id={c.id} canDisconnect={c.userId === ws.user.id} />}
    >
      <Link
        href="/account/shopify"
        className="mb-5 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden /> All stores
      </Link>

      <div className="space-y-6">
        <section className="glass rounded-2xl p-5 sm:p-6">
          <h2 className="text-lg font-semibold tracking-tight">Performance · last 30 days</h2>
          <div className="mt-4">
            {snap ? (
              <StorePerformance snap={snap} rates={rates} />
            ) : (
              <p className="text-sm text-muted-foreground">No data yet — press Refresh.</p>
            )}
          </div>
        </section>

        {snap?.insights ? (
          <section className="glass rounded-2xl p-5 sm:p-6">
            <h2 className="text-lg font-semibold tracking-tight">Store data analysis</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              From your real orders in the last 30 days — totals only, no customer details.
            </p>
            <div className="mt-4">
              <StoreInsightsPanel insights={snap.insights} />
            </div>
          </section>
        ) : null}

        <section className="glass rounded-2xl p-5 sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">
                Settings health for your market
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Checks your Shopify settings against what shoppers in your target market expect.
              </p>
            </div>
            <form className="flex min-w-0 max-w-full items-center gap-2 text-sm">
              <label htmlFor="mk" className="shrink-0 text-muted-foreground">
                Market
              </label>
              <select
                id="mk"
                name="market"
                defaultValue={market ?? ''}
                className="h-9 min-w-0 rounded-lg border border-input bg-background/60 px-2 text-base pointer-fine:text-sm"
              >
                <option value="">Choose…</option>
                {MARKET_REGIONS.map((r) => (
                  <optgroup key={r.region} label={r.region}>
                    {r.markets.map((m) => (
                      <option key={m.code} value={m.code}>
                        {m.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <button className="btn-ghost h-9 rounded-full px-3 text-sm">Check</button>
            </form>
          </div>
          {!settings ? (
            <p className="mt-4 text-sm text-muted-foreground">
              Settings not read yet — press Refresh.
            </p>
          ) : (
            <>
              <dl className="mt-5 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                {[
                  ['Store currency', settings.currency],
                  [
                    'Prices shown in',
                    settings.presentmentCurrencies.join(', ') || settings.currency,
                  ],
                  [
                    'Ships to',
                    settings.shipsToCountries.length
                      ? `${settings.shipsToCountries.length} countries`
                      : '—',
                  ],
                  [
                    'Taxes in prices',
                    settings.taxesIncluded == null
                      ? '—'
                      : settings.taxesIncluded
                        ? 'Included'
                        : 'Added at checkout',
                  ],
                  [
                    'Digital wallets',
                    settings.wallets ? settings.wallets.join(', ') || 'None' : 'Not readable',
                  ],
                  ['Timezone', settings.timezone ?? '—'],
                ].map(([k, val]) => (
                  <div key={k} className="rounded-xl border border-border/70 p-3">
                    <dt className="text-xs text-muted-foreground">{k}</dt>
                    <dd className="mt-0.5 font-medium">{val}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-5">
                {!market ? (
                  <p className="text-sm text-muted-foreground">
                    Choose your target market to check these settings against it.
                  </p>
                ) : findings.length === 0 ? (
                  <p className="flex items-center gap-2 text-sm text-success">
                    <ShieldCheck className="h-4 w-4" aria-hidden /> No settings problems found for{' '}
                    {MARKET_PLAYBOOKS[market]?.name}.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {findings.map((f) => (
                      <li
                        key={f.title}
                        className="flex flex-col gap-1 rounded-xl border border-border/70 p-3 sm:flex-row sm:items-start sm:gap-3"
                      >
                        <span
                          className={cn(
                            'w-fit rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase',
                            SEV[f.severity],
                          )}
                        >
                          {f.severity}
                        </span>
                        <div>
                          <div className="font-medium">{f.title}</div>
                          <div className="text-sm text-muted-foreground">{f.detail}</div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </section>

        <section className="glass rounded-2xl p-5 sm:p-6">
          <h2 className="text-lg font-semibold tracking-tight">Tracking pixels</h2>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Add Google Analytics 4, Meta, TikTok and Microsoft Clarity to your storefront. StoreLens
            installs one small loader through Shopify (a ScriptTag) — remove an id and save to take
            it off. It tracks storefront pages (page views, browsing); purchase events inside
            Shopify checkout still need the official channel app or a custom pixel in Customer
            events. Don’t add a pixel here that an app already installs, or events will be counted
            twice.
          </p>
          <div className="mt-5">
            {canPixels ? (
              <PixelsForm id={c.id} initial={pixels} />
            ) : (
              <p className="rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm">
                This connection was made before pixel access existed. Reconnect the store on the
                Store performance page to grant it.
              </p>
            )}
          </div>
        </section>

        <section className="glass rounded-2xl p-5 sm:p-6">
          <h2 className="text-lg font-semibold tracking-tight">Open in Shopify admin</h2>
          <div className="mt-4 flex flex-wrap gap-2">
            {ADMIN_LINKS.map(([path, label]) => (
              <a
                key={path}
                href={`https://${c.shopDomain}/admin/${path}`}
                target="_blank"
                rel="noreferrer"
                className="btn-ghost inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-sm"
              >
                {label} <ExternalLink className="h-3.5 w-3.5" aria-hidden />
              </a>
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
