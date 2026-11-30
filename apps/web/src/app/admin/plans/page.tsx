import { PlanEditor } from '@/components/admin/forms';
import { requireAdmin } from '@/lib/admin';
import { getPlans } from '@/lib/billing';

export const metadata = { title: 'Admin · Plans & pricing' };
export const dynamic = 'force-dynamic';

export default async function AdminPlansPage() {
  await requireAdmin();
  const plans = await getPlans(false);
  return (
    <div className="space-y-6">
      <p className="max-w-3xl text-sm text-muted-foreground">
        Prices, limits, features and pricing-card copy are stored here and used everywhere (pricing
        page, limits, report features). Leave a price empty to show “Pricing coming soon”. Online
        payments are not connected yet: changing a price does not charge anyone.
      </p>
      {plans.map((p) => (
        <section key={p.id} className="rounded-2xl border border-border bg-card p-5">
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="text-lg font-semibold">{p.name}</h2>
            <code className="text-xs text-muted-foreground">{p.id}</code>
          </div>
          <PlanEditor plan={p} />
        </section>
      ))}
    </div>
  );
}
