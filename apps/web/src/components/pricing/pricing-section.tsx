import { currentUser } from '@/lib/auth';
import { entitlementsFor, formatPrice, getPlans } from '@/lib/billing';
import { db } from '@/lib/db';
import { paymentsEnabled } from '@/lib/stripe';
import { PricingCards, type PricingPlan } from './pricing-cards';

/** Server wrapper: loads plans from the database and the viewer's current/pending plan. */
export async function PricingSection() {
  const [plans, user] = await Promise.all([getPlans(true), currentUser().catch(() => null)]);
  if (plans.length === 0)
    return (
      <p className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
        Plans are being finalized. Check back soon.
      </p>
    );
  const cards: PricingPlan[] = plans.map((p) => ({
    id: p.id,
    name: p.name,
    tagline: p.tagline,
    description: p.description,
    monthly: formatPrice(p.priceMonthlyCents, p.currency),
    yearly: formatPrice(p.priceYearlyCents, p.currency),
    yearlySavingPct:
      p.priceMonthlyCents && p.priceYearlyCents
        ? Math.max(0, Math.round((1 - p.priceYearlyCents / (p.priceMonthlyCents * 12)) * 100)) ||
          null
        : null,
    highlights: p.highlights,
    highlighted: p.highlighted,
    limits: p.limits,
    features: p.features,
    buyable: {
      month: paymentsEnabled() && Boolean(p.stripePriceMonthlyId),
      year: paymentsEnabled() && Boolean(p.stripePriceYearlyId),
    },
  }));
  let viewer: Parameters<typeof PricingCards>[0]['viewer'] = { signedIn: false };
  if (user) {
    const [ent, pending] = await Promise.all([
      entitlementsFor(user),
      db().planRequest.findFirst({
        where: { userId: user.id, status: 'pending' },
        select: { planId: true },
      }),
    ]);
    viewer = {
      signedIn: true,
      currentPlanId: ent?.source === 'plan' && ent.status === 'active' ? ent.planId : null,
      pendingPlanId: pending?.planId ?? null,
    };
  }
  return <PricingCards plans={cards} viewer={viewer} />;
}
