import { NextResponse } from 'next/server';
import { PlanRequestInputSchema } from '@storelens/shared';
import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { apiError, handle, parseBody } from '@/lib/request';
import { ensureCustomer, stripe } from '@/lib/stripe';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/billing/checkout — start a Stripe Checkout session for a plan + interval.
 * Nothing is activated here: the subscription becomes active only when Stripe confirms payment
 * through the webhook. Returns { url } to redirect the browser to Stripe.
 */
export function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const s = stripe();
    if (!s) return apiError(409, 'PAYMENTS_DISABLED', 'Online payments are not available yet.');
    const user = await currentUser();
    if (!user) return apiError(401, 'SIGN_IN_REQUIRED', 'Sign in to choose a plan.');
    if (user.status === 'suspended')
      return apiError(
        403,
        'ACCOUNT_SUSPENDED',
        'Your account is suspended. Please contact support.',
      );
    const input = await parseBody(req, PlanRequestInputSchema);
    const plan = await db().plan.findUnique({ where: { id: input.planId } });
    if (!plan?.active) return apiError(404, 'PLAN_NOT_FOUND', 'That plan is not available.');
    const price = input.interval === 'year' ? plan.stripePriceYearlyId : plan.stripePriceMonthlyId;
    if (!price)
      return apiError(
        409,
        'PRICE_NOT_SET',
        `${plan.name} can’t be bought online yet for this billing period. Request it instead and we’ll set it up.`,
      );

    const existing = await db().subscription.findUnique({ where: { userId: user.id } });
    const appUrl = env().NEXT_PUBLIC_APP_URL;
    const customer = await ensureCustomer(user.id);

    // Already paying through Stripe: plan changes happen in the billing portal.
    if (
      existing?.stripeSubscriptionId &&
      ['active', 'trialing', 'past_due'].includes(existing.status)
    ) {
      const portal = await s.billingPortal.sessions.create({
        customer,
        return_url: `${appUrl}/account`,
      });
      return NextResponse.json({ url: portal.url, portal: true });
    }

    const session = await s.checkout.sessions.create({
      mode: 'subscription',
      customer,
      client_reference_id: user.id,
      line_items: [{ price, quantity: 1 }],
      allow_promotion_codes: true,
      metadata: { userId: user.id, planId: plan.id, interval: input.interval },
      subscription_data: {
        metadata: { userId: user.id, planId: plan.id, interval: input.interval },
      },
      success_url: `${appUrl}/account?checkout=success`,
      cancel_url: `${appUrl}/pricing?checkout=canceled`,
    });
    if (!session.url) return apiError(502, 'CHECKOUT_FAILED', 'Could not start checkout.');
    return NextResponse.json({ url: session.url });
  });
}
