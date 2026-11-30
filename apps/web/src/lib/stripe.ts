import 'server-only';
import Stripe from 'stripe';
import { mapStripeSubscriptionStatus, toStripeAmount } from '@storelens/shared';
import { db } from './db';
import { env } from './env';

let client: Stripe | null | undefined;

/** Stripe client, or null when STRIPE_SECRET_KEY is not configured. */
export function stripe(): Stripe | null {
  if (client !== undefined) return client;
  const key = env().STRIPE_SECRET_KEY;
  client = key ? new Stripe(key, { appInfo: { name: 'StoreLens' } }) : null;
  return client;
}

export function paymentsEnabled(): boolean {
  return Boolean(env().STRIPE_SECRET_KEY);
}

/** Test-mode key? Shown in the admin so nobody mistakes test charges for revenue. */
export function stripeMode(): 'live' | 'test' | 'off' {
  const key = env().STRIPE_SECRET_KEY;
  if (!key) return 'off';
  return key.startsWith('sk_live_') || key.startsWith('rk_live_') ? 'live' : 'test';
}

/** Get or create the Stripe customer for a user (stored on User.stripeCustomerId). */
export async function ensureCustomer(userId: string): Promise<string> {
  const s = stripe();
  if (!s) throw new Error('Stripe is not configured');
  const user = await db().user.findUniqueOrThrow({ where: { id: userId } });
  if (user.stripeCustomerId) return user.stripeCustomerId;
  const customer = await s.customers.create({
    email: user.email,
    name: [user.firstName, user.lastName].filter(Boolean).join(' ') || user.name || undefined,
    phone: user.phone ?? undefined,
    metadata: { userId: user.id, storeUrl: user.storeUrl ?? '' },
  });
  await db().user.update({ where: { id: userId }, data: { stripeCustomerId: customer.id } });
  return customer.id;
}

/**
 * Create Stripe prices for a plan's current monthly / yearly amounts and store their ids.
 * Stripe prices are immutable, so a changed amount gets a new price and the old one is archived.
 * Products use a stable id (`storelens_<planId>`).
 */
export async function syncPlanToStripe(planId: string): Promise<{
  monthly: string | null;
  yearly: string | null;
}> {
  const s = stripe();
  if (!s) throw new Error('Stripe is not configured');
  const api: Stripe = s;
  const plan = await db().plan.findUniqueOrThrow({ where: { id: planId } });
  const productId = `storelens_${plan.id}`;
  try {
    await s.products.update(productId, {
      name: `StoreLens ${plan.name}`,
      description: plan.tagline,
      active: plan.active,
    });
  } catch (e) {
    if ((e as { code?: string }).code !== 'resource_missing') throw e;
    await s.products.create({
      id: productId,
      name: `StoreLens ${plan.name}`,
      description: plan.tagline,
      metadata: { planId: plan.id },
    });
  }

  const currency = plan.currency.toLowerCase();
  async function ensurePrice(
    existingId: string | null,
    cents: number | null,
    interval: 'month' | 'year',
  ): Promise<string | null> {
    if (existingId) {
      const current = await api.prices.retrieve(existingId).catch(() => null);
      const amount = cents == null ? null : toStripeAmount(cents, currency);
      if (
        current &&
        current.active &&
        amount != null &&
        current.unit_amount === amount &&
        current.currency === currency &&
        current.recurring?.interval === interval
      )
        return existingId;
      if (current?.active) await api.prices.update(existingId, { active: false });
    }
    if (cents == null) return null;
    const price = await api.prices.create({
      product: productId,
      currency,
      unit_amount: toStripeAmount(cents, currency),
      recurring: { interval },
      metadata: { planId: plan.id, interval },
    });
    return price.id;
  }

  const monthly = await ensurePrice(plan.stripePriceMonthlyId, plan.priceMonthlyCents, 'month');
  const yearly = await ensurePrice(plan.stripePriceYearlyId, plan.priceYearlyCents, 'year');
  await db().plan.update({
    where: { id: plan.id },
    data: { stripePriceMonthlyId: monthly, stripePriceYearlyId: yearly },
  });
  return { monthly, yearly };
}

/** Resolve plan + interval from a Stripe price id (falls back to price metadata). */
async function planForPrice(
  price: Stripe.Price | null | undefined,
): Promise<{ planId: string; interval: 'month' | 'year' } | null> {
  if (!price) return null;
  const plan = await db().plan.findFirst({
    where: { OR: [{ stripePriceMonthlyId: price.id }, { stripePriceYearlyId: price.id }] },
  });
  const interval = price.recurring?.interval === 'year' ? 'year' : 'month';
  if (plan) return { planId: plan.id, interval };
  const metaPlan = price.metadata?.planId;
  if (metaPlan && (await db().plan.findUnique({ where: { id: metaPlan } })))
    return { planId: metaPlan, interval };
  return null;
}

async function userForCustomer(
  customerId: string | null,
  metadataUserId?: string,
): Promise<string | null> {
  if (metadataUserId && (await db().user.findUnique({ where: { id: metadataUserId } })))
    return metadataUserId;
  if (!customerId) return null;
  const u = await db().user.findUnique({ where: { stripeCustomerId: customerId } });
  return u?.id ?? null;
}

const idOf = (v: string | { id: string } | null | undefined) =>
  v == null ? null : typeof v === 'string' ? v : v.id;

/** Mirror a Stripe subscription into our Subscription row (one per user). */
export async function upsertSubscriptionFromStripe(sub: Stripe.Subscription): Promise<void> {
  const customerId = idOf(sub.customer);
  const userId = await userForCustomer(customerId, sub.metadata?.userId);
  if (!userId) {
    console.warn('[stripe] subscription without a known user', sub.id);
    return;
  }
  const item = sub.items.data[0];
  const mapped = await planForPrice(item?.price);
  if (!mapped) {
    console.warn('[stripe] subscription price does not match a plan', sub.id);
    return;
  }
  const status = mapStripeSubscriptionStatus(sub.status);
  const data = {
    planId: mapped.planId,
    interval: mapped.interval,
    status,
    trialEndsAt: sub.trial_end ? new Date(sub.trial_end * 1000) : null,
    currentPeriodStart: item ? new Date(item.current_period_start * 1000) : new Date(),
    currentPeriodEnd: item ? new Date(item.current_period_end * 1000) : null,
    cancelAtPeriodEnd: sub.cancel_at_period_end,
    stripeCustomerId: customerId,
    stripeSubscriptionId: sub.id,
    updatedByAdminId: null,
  };
  await db().subscription.upsert({
    where: { userId },
    create: { userId, ...data },
    update: data,
  });
  if (customerId)
    await db()
      .user.updateMany({
        where: { id: userId, stripeCustomerId: null },
        data: { stripeCustomerId: customerId },
      })
      .catch(() => undefined);
  // An approved online payment supersedes any pending manual request.
  if (status === 'active' || status === 'trialing')
    await db().planRequest.updateMany({
      where: { userId, status: 'pending' },
      data: { status: 'approved', decidedAt: new Date() },
    });
}

/** Record an invoice as a Payment (idempotent on the invoice id). */
export async function recordInvoice(
  inv: Stripe.Invoice,
  status: 'succeeded' | 'failed',
): Promise<void> {
  if (!inv.id) return;
  const customerId = idOf(inv.customer);
  const details = inv.parent?.subscription_details;
  const userId = await userForCustomer(customerId, details?.metadata?.userId ?? undefined);
  const line = inv.lines?.data?.[0];
  const priceId =
    line?.pricing?.price_details?.price ?? (line as { price?: { id?: string } })?.price?.id;
  const s = stripe();
  const price =
    s && typeof priceId === 'string' ? await s.prices.retrieve(priceId).catch(() => null) : null;
  const mapped = await planForPrice(price);
  const amount = status === 'succeeded' ? inv.amount_paid : inv.amount_due;
  const data = {
    userId,
    planId: mapped?.planId ?? null,
    interval: mapped?.interval ?? null,
    amountCents: amount,
    currency: inv.currency.toUpperCase(),
    status,
    description: line?.description ?? inv.description ?? null,
    stripeCustomerId: customerId,
    receiptUrl: inv.hosted_invoice_url ?? null,
  } as const;
  await db().payment.upsert({
    where: { stripeInvoiceId: inv.id },
    create: { stripeInvoiceId: inv.id, ...data },
    update: data,
  });
}

/** Refund the charge behind a recorded invoice payment (full refund). */
export async function refundPayment(paymentId: string): Promise<void> {
  const s = stripe();
  if (!s) throw new Error('Stripe is not configured');
  const p = await db().payment.findUniqueOrThrow({ where: { id: paymentId } });
  if (p.status !== 'succeeded') throw new Error('Only successful payments can be refunded');
  let paymentIntent = p.stripePaymentIntentId;
  if (!paymentIntent && p.stripeInvoiceId) {
    const inv = await s.invoices.retrieve(p.stripeInvoiceId, { expand: ['payments'] });
    const paid = inv.payments?.data.find((x) => x.status === 'paid') ?? inv.payments?.data[0];
    paymentIntent = idOf(paid?.payment.payment_intent ?? null);
  }
  if (!paymentIntent) throw new Error('No card payment found for this invoice');
  await s.refunds.create({ payment_intent: paymentIntent });
  await db().payment.update({
    where: { id: p.id },
    data: { status: 'refunded', stripePaymentIntentId: paymentIntent },
  });
}
