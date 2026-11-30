import { describe, expect, it } from 'vitest';
import {
  mapStripeSubscriptionStatus,
  toStripeAmount,
  DEFAULT_FREE_TIER,
  PlanUpdateSchema,
  checkAuditAllowance,
  monthStart,
  monthlyRevenueCents,
  resolveEntitlements,
  subscriptionIsCurrent,
  type SubscriptionLike,
} from '../src';

const NOW = new Date('2026-12-15T12:00:00Z');
const premium = {
  id: 'premium',
  name: 'Premium',
  limits: { auditsPerMonth: 25, storesPerMonth: 3, historyDays: 365 },
  features: { pdfExport: true, demographics: true, markets: true, revenueEstimates: true },
};
const sub = (over: Partial<SubscriptionLike> = {}): SubscriptionLike => ({
  planId: 'premium',
  status: 'active',
  trialEndsAt: null,
  currentPeriodStart: new Date('2026-12-01T00:00:00Z'),
  currentPeriodEnd: null,
  ...over,
});

describe('subscriptionIsCurrent', () => {
  it('trials count only inside the trial window; only active/trialing grant a plan', () => {
    expect(
      subscriptionIsCurrent(sub({ status: 'trialing', trialEndsAt: new Date('2026-12-20') }), NOW),
    ).toBe(true);
    expect(
      subscriptionIsCurrent(sub({ status: 'trialing', trialEndsAt: new Date('2026-12-01') }), NOW),
    ).toBe(false);
    expect(subscriptionIsCurrent(sub({ status: 'trialing', trialEndsAt: null }), NOW)).toBe(false);
    expect(subscriptionIsCurrent(sub({ status: 'active' }), NOW)).toBe(true);
    expect(
      subscriptionIsCurrent(
        sub({ status: 'active', currentPeriodEnd: new Date('2026-12-01') }),
        NOW,
      ),
    ).toBe(false);
    for (const status of ['past_due', 'canceled', 'expired'] as const)
      expect(subscriptionIsCurrent(sub({ status }), NOW)).toBe(false);
  });
});

describe('resolveEntitlements', () => {
  const base = { freeTier: DEFAULT_FREE_TIER, now: NOW };

  it('admins are unlimited with every feature', () => {
    const e = resolveEntitlements({ ...base, isAdmin: true, subscription: null, plan: null });
    expect(e.source).toBe('admin');
    expect(e.limits.auditsPerMonth).toBeNull();
    expect(Object.values(e.features).every(Boolean)).toBe(true);
  });

  it('a current subscription grants its plan', () => {
    const e = resolveEntitlements({ ...base, isAdmin: false, subscription: sub(), plan: premium });
    expect(e).toMatchObject({ source: 'plan', planId: 'premium', status: 'active' });
    expect(e.features.pdfExport).toBe(true);
    expect(e.periodStart).toEqual(monthStart(NOW));
  });

  it('expired trials and unpaid subscriptions fall back to the free tier — never a paid plan', () => {
    const trialOver = resolveEntitlements({
      ...base,
      isAdmin: false,
      subscription: sub({ status: 'trialing', trialEndsAt: new Date('2026-12-01') }),
      plan: premium,
    });
    expect(trialOver).toMatchObject({ source: 'free', status: 'expired', planName: 'Free' });
    expect(trialOver.features.pdfExport).toBe(false);
    expect(
      resolveEntitlements({
        ...base,
        isAdmin: false,
        subscription: sub({ status: 'past_due' }),
        plan: premium,
      }).source,
    ).toBe('free');
    expect(
      resolveEntitlements({ ...base, isAdmin: false, subscription: null, plan: null }).status,
    ).toBe('none');
  });

  it('corrupt plan JSON fails closed to the free tier', () => {
    const e = resolveEntitlements({
      ...base,
      isAdmin: false,
      subscription: sub(),
      plan: { ...premium, limits: { nope: 1 } },
    });
    expect(e.source).toBe('free');
  });
});

describe('checkAuditAllowance', () => {
  const ent = resolveEntitlements({
    isAdmin: false,
    subscription: sub(),
    plan: premium,
    freeTier: DEFAULT_FREE_TIER,
    now: NOW,
  });

  it('enforces monthly audits and new-store limits', () => {
    expect(checkAuditAllowance(ent, { auditsThisPeriod: 24, storesThisPeriod: 2 }, true)).toEqual({
      ok: true,
    });
    expect(
      checkAuditAllowance(ent, { auditsThisPeriod: 25, storesThisPeriod: 0 }, false),
    ).toMatchObject({ ok: false, code: 'PLAN_AUDIT_LIMIT' });
    expect(
      checkAuditAllowance(ent, { auditsThisPeriod: 3, storesThisPeriod: 3 }, true),
    ).toMatchObject({ ok: false, code: 'PLAN_STORE_LIMIT' });
    // Re-auditing a store already counted this month is fine at the store limit.
    expect(checkAuditAllowance(ent, { auditsThisPeriod: 3, storesThisPeriod: 3 }, false)).toEqual({
      ok: true,
    });
  });

  it('null limits are unlimited', () => {
    const unlimited = {
      ...ent,
      limits: { auditsPerMonth: null, storesPerMonth: null, historyDays: null },
    };
    expect(
      checkAuditAllowance(unlimited, { auditsThisPeriod: 9999, storesThisPeriod: 9999 }, true),
    ).toEqual({ ok: true });
  });
});

describe('monthlyRevenueCents', () => {
  it('counts only active paid subscriptions, normalizing yearly to monthly', () => {
    const prices = { priceMonthlyCents: 4900, priceYearlyCents: 46800 };
    expect(monthlyRevenueCents({ status: 'active', interval: 'month' }, prices)).toBe(4900);
    expect(monthlyRevenueCents({ status: 'active', interval: 'year' }, prices)).toBe(3900);
    expect(monthlyRevenueCents({ status: 'trialing', interval: 'month' }, prices)).toBe(0);
    expect(
      monthlyRevenueCents(
        { status: 'active', interval: 'month' },
        { priceMonthlyCents: null, priceYearlyCents: null },
      ),
    ).toBe(0);
  });
});

describe('PlanUpdateSchema', () => {
  it('validates admin edits', () => {
    const ok = {
      name: 'Premium',
      tagline: 'x',
      description: 'y',
      priceMonthlyCents: 4900,
      priceYearlyCents: null,
      currency: 'USD',
      limits: { auditsPerMonth: 25, storesPerMonth: 3, historyDays: null },
      features: { pdfExport: true, demographics: true, markets: true, revenueEstimates: false },
      highlights: ['A'],
      highlighted: true,
      active: true,
    };
    expect(PlanUpdateSchema.safeParse(ok).success).toBe(true);
    expect(PlanUpdateSchema.safeParse({ ...ok, currency: 'usd' }).success).toBe(false);
    expect(PlanUpdateSchema.safeParse({ ...ok, priceMonthlyCents: -1 }).success).toBe(false);
  });
});

describe('mapStripeSubscriptionStatus', () => {
  it('maps Stripe statuses to ours', () => {
    expect(mapStripeSubscriptionStatus('active')).toBe('active');
    expect(mapStripeSubscriptionStatus('trialing')).toBe('trialing');
    expect(mapStripeSubscriptionStatus('canceled')).toBe('canceled');
    expect(mapStripeSubscriptionStatus('incomplete_expired')).toBe('expired');
    expect(mapStripeSubscriptionStatus('unpaid')).toBe('past_due');
    expect(mapStripeSubscriptionStatus('incomplete')).toBe('past_due');
  });
});

describe('toStripeAmount', () => {
  it('keeps minor units and divides zero-decimal currencies', () => {
    expect(toStripeAmount(4900, 'USD')).toBe(4900);
    expect(toStripeAmount(490000, 'JPY')).toBe(4900);
  });
});
