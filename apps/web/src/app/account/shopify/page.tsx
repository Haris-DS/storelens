import type { Metadata } from 'next';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, ShieldCheck } from 'lucide-react';
import { isStaff } from '@storelens/shared';
import { AppShell } from '@/components/app-shell';
import { ConnectAppForm } from '@/components/shopify/connect-app-form';
import { ConnectShopifyForm } from '@/components/shopify/connect-form';
import { ConnectionActions } from '@/components/shopify/connection-actions';
import { StorePerformance } from '@/components/shopify/store-performance';
import { db } from '@/lib/db';
import { usdRatesFor } from '@/lib/fx';
import { shopifyConfigured, snapshotOf } from '@/lib/shopify';
import { loadWorkspace } from '@/lib/workspace';

export const metadata: Metadata = { title: 'Store performance' };
export const dynamic = 'force-dynamic';

const ERRORS: Record<string, string> = {
  disabled: 'Shopify connection is not available yet.',
  signature: 'Shopify’s response could not be verified. Please try again.',
  invalid: 'The response from Shopify was incomplete. Please try again.',
  state: 'The connection expired or was started in another browser. Please try again.',
  session: 'Please sign in with the same account you started the connection from.',
  exchange: 'Shopify did not issue access. Please try again.',
};

export default async function ShopifyPage({
  searchParams,
}: {
  searchParams: Promise<{ connected?: string; error?: string }>;
}) {
  const ws = await loadWorkspace('/account/shopify');
  const { connected, error } = await searchParams;
  const connections = await db().shopifyConnection.findMany({
    where: { userId: ws.user.id },
    orderBy: { installedAt: 'asc' },
    select: {
      id: true,
      shopDomain: true,
      shopName: true,
      primaryDomain: true,
      planName: true,
      themeName: true,
      status: true,
      lastSyncedAt: true,
      lastError: true,
      snapshot: true,
    },
  });
  // Performance is shown in US dollars (ADR-017); rates are fetched only for other currencies.
  const rates = await usdRatesFor(...connections.map((c) => snapshotOf(c.snapshot)?.currency));
  const enabled = shopifyConfigured();
  return (
    <AppShell
      active="stores"
      name={ws.profile.name}
      email={ws.user.email}
      planLabel={ws.planLabel}
      isAdmin={isStaff(ws.user.role)}
      title="Store performance"
      description="Connect your Shopify store to see real revenue, orders and best sellers next to your audits."
    >
      {connected ? (
        <p className="mb-5 flex items-center gap-2 rounded-2xl border border-primary/40 bg-primary/10 p-4 text-sm">
          <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden /> Store connected.
        </p>
      ) : null}
      {error ? (
        <p
          role="alert"
          className="mb-5 flex items-center gap-2 rounded-2xl border border-destructive/40 bg-destructive/5 p-4 text-sm"
        >
          <AlertTriangle className="h-4 w-4 text-destructive" aria-hidden />
          {ERRORS[error] ?? 'The connection failed. Please try again.'}
        </p>
      ) : null}

      <div className="space-y-6">
        {connections.map((c) => {
          const snap = snapshotOf(c.snapshot);
          return (
            <section key={c.id} className="glass rounded-2xl p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold tracking-tight">
                    <Link href={`/account/shopify/${c.id}`} className="hover:underline">
                      {c.shopName ?? c.shopDomain}
                    </Link>
                  </h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {c.primaryDomain ?? c.shopDomain}
                    {c.planName ? ` · Shopify ${c.planName}` : ''}
                    {c.themeName ? ` · Theme: ${c.themeName}` : ''}
                    {c.lastSyncedAt
                      ? ` · Updated ${c.lastSyncedAt.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}`
                      : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/account/shopify/${c.id}`}
                    className="btn-glow inline-flex h-9 items-center rounded-full px-4 text-sm font-semibold"
                  >
                    Manage store
                  </Link>
                  <ConnectionActions id={c.id} />
                </div>
              </div>
              {c.status !== 'active' ? (
                <p className="mt-4 rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm">
                  {c.status === 'uninstalled'
                    ? 'StoreLens was removed from this store or its access was revoked. Reconnect it below.'
                    : `The last refresh failed: ${c.lastError ?? 'unknown error'}.`}
                </p>
              ) : null}
              <div className="mt-5">
                {snap ? (
                  <StorePerformance snap={snap} rates={rates} />
                ) : (
                  <p className="text-sm text-muted-foreground">No data yet — press Refresh.</p>
                )}
              </div>
            </section>
          );
        })}

        <section className="glass max-w-3xl rounded-2xl p-6">
          <h2 className="text-lg font-semibold tracking-tight">
            {connections.length ? 'Connect another store' : 'Connect your Shopify store'}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Connect with your own Shopify app’s credentials to see real sales, countries, channels,
            timing and returning customers next to your audits.
          </p>
          <div className="mt-4">
            <ConnectAppForm />
          </div>
          {enabled ? (
            <div className="mt-6 border-t border-border pt-5">
              <p className="mb-3 text-sm font-medium">Or install the StoreLens app (one click)</p>
              <ConnectShopifyForm />
            </div>
          ) : null}
          <ul className="mt-5 space-y-2 text-sm text-muted-foreground">
            <li className="flex gap-2">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
              Read-only access to orders and products. Credentials are encrypted; we never show them
              again.
            </li>
            <li className="flex gap-2">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
              We keep totals only (revenue, orders, product titles) — no customer names or emails.
            </li>
            <li className="flex gap-2">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
              Disconnect any time; access is revoked on Shopify immediately.
            </li>
          </ul>
        </section>
      </div>
    </AppShell>
  );
}
