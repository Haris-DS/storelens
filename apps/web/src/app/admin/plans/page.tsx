import { PlanEditor, StripeSyncButton } from '@/components/admin/forms';
import { requireSuperAdmin } from '@/lib/admin';
import { getPlans } from '@/lib/billing';
import { stripeMode } from '@/lib/stripe';

export const metadata = { title: 'Admin · Plans & pricing' };
export const dynamic = 'force-dynamic';

export default async function AdminPlansPage() {
  await requireSuperAdmin();
  const plans = await getPlans(false);
  const mode = stripeMode();
  return (
    <div className="space-y-6">
      <p className="max-w-3xl text-sm text-muted-foreground">
        Prices, limits, features and pricing-card copy are stored here and used everywhere (pricing
        page, checkout, limits, report features). Leave a price empty to show “Pricing coming soon”.{' '}
        {mode === 'off'
          ? 'Stripe is not connected, so plans are requested and activated by an admin.'
          : `Saving publishes prices to Stripe (${mode} mode). Existing subscribers keep their current price until they change plan.`}
      </p>
      {plans.map((p) => (
        <section key={p.id} className="rounded-2xl border border-border bg-card p-5">
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="text-lg font-semibold">{p.name}</h2>
            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              {mode !== 'off' ? (
                <>
                  <span>
                    Stripe: monthly {p.stripePriceMonthlyId ? '✓' : '—'} · yearly{' '}
                    {p.stripePriceYearlyId ? '✓' : '—'}
                  </span>
                  <StripeSyncButton planId={p.id} />
                </>
              ) : null}
              <code>{p.id}</code>
            </div>
          </div>
          <PlanEditor plan={p} />
        </section>
      ))}
    </div>
  );
}
