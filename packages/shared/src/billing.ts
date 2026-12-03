import { z } from 'zod';

/**
 * Plans, subscriptions and entitlements (commercial layer).
 *
 * Prices, limits and features live in the database and are edited by admins; this module only
 * validates their shape and decides what a user may do. It never treats a payment as made:
 * only `trialing` (inside its trial window) and `active` subscriptions grant a plan.
 */

export const PLAN_IDS = ['basic', 'premium', 'ultra'] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export const SUBSCRIPTION_STATUSES = [
  'trialing',
  'active',
  'past_due',
  'canceled',
  'expired',
] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const BILLING_INTERVALS = ['month', 'year'] as const;
export type BillingInterval = (typeof BILLING_INTERVALS)[number];

/**
 * pending = signed up, waiting for an admin to approve (when sign-up approval is on);
 * rejected = an admin declined the sign-up; suspended = blocked after being active.
 * Only `active` accounts can use the app.
 */
export const USER_STATUSES = ['pending', 'active', 'suspended', 'rejected'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

/** Why an account that is not active cannot use the app (shown to the customer). */
export function inactiveAccountMessage(status: UserStatus): string {
  switch (status) {
    case 'pending':
      return 'Your account is waiting for approval. We will email you as soon as it is approved.';
    case 'rejected':
      return 'Your sign-up was not approved. Please contact support if you think this is a mistake.';
    default:
      return 'Your account is suspended. Please contact support.';
  }
}

export const PLAN_REQUEST_STATUSES = ['pending', 'approved', 'rejected', 'canceled'] as const;
export type PlanRequestStatus = (typeof PLAN_REQUEST_STATUSES)[number];

/** null = unlimited. */
const limit = z.number().int().min(0).max(100_000).nullable();

export const PlanLimitsSchema = z.object({
  auditsPerMonth: limit,
  storesPerMonth: limit,
  /** How far back the dashboard lists audits. */
  historyDays: limit,
});
export type PlanLimits = z.infer<typeof PlanLimitsSchema>;

/** Feature switches. Each one gates a real, implemented feature. */
export const PlanFeaturesSchema = z.object({
  pdfExport: z.boolean(),
  demographics: z.boolean(),
  markets: z.boolean(),
  revenueEstimates: z.boolean(),
});
export type PlanFeatures = z.infer<typeof PlanFeaturesSchema>;
export type FeatureKey = keyof PlanFeatures;

export const FEATURE_LABELS: Record<FeatureKey, string> = {
  pdfExport: 'Downloadable PDF reports',
  demographics: 'Audience & demographic insights',
  markets: 'Country playbooks & local payment checks',
  revenueEstimates: 'Revenue opportunity estimates',
};

export const PlanHighlightsSchema = z.array(z.string().min(1).max(140)).max(14);

export const SignupSettingSchema = z.object({
  /** Plan new accounts start a trial on; null = no trial (free tier). */
  planId: z.enum(PLAN_IDS).nullable(),
  trialDays: z.number().int().min(0).max(90),
  /** New accounts wait for an admin to approve them before they can use the app. */
  requireApproval: z.boolean().default(true),
});
export type SignupSetting = z.infer<typeof SignupSettingSchema>;

/** Accounts without a current plan (no subscription, or trial/subscription ended). */
export const FreeTierSchema = PlanLimitsSchema;
export type FreeTier = PlanLimits;

export const DEFAULT_SIGNUP: SignupSetting = {
  planId: 'premium',
  trialDays: 14,
  requireApproval: true,
};
export const DEFAULT_FREE_TIER: FreeTier = {
  auditsPerMonth: 2,
  storesPerMonth: 1,
  historyDays: 30,
};
const FREE_FEATURES: PlanFeatures = {
  pdfExport: false,
  demographics: false,
  markets: false,
  revenueEstimates: false,
};
const ALL_FEATURES: PlanFeatures = {
  pdfExport: true,
  demographics: true,
  markets: true,
  revenueEstimates: true,
};

/** Admin input when editing a plan. Prices in minor units; null = "coming soon". */
export const PlanUpdateSchema = z.object({
  name: z.string().trim().min(1).max(40),
  tagline: z.string().trim().min(1).max(80),
  description: z.string().trim().min(1).max(300),
  priceMonthlyCents: z.number().int().min(0).max(10_000_000).nullable(),
  priceYearlyCents: z.number().int().min(0).max(100_000_000).nullable(),
  currency: z
    .string()
    .trim()
    .regex(/^[A-Z]{3}$/, 'Use a 3-letter currency code'),
  limits: PlanLimitsSchema,
  features: PlanFeaturesSchema,
  highlights: PlanHighlightsSchema,
  highlighted: z.boolean(),
  active: z.boolean(),
});
export type PlanUpdate = z.infer<typeof PlanUpdateSchema>;

/** Admin input when changing a user's account/subscription. */
export const AdminUserUpdateSchema = z.object({
  status: z.enum(USER_STATUSES).optional(),
  /** Super admins only: appoint or remove staff admins (super admins are set by env). */
  role: z.enum(['user', 'admin']).optional(),
  subscription: z
    .object({
      planId: z.enum(PLAN_IDS),
      status: z.enum(SUBSCRIPTION_STATUSES),
      interval: z.enum(BILLING_INTERVALS),
      /** ISO date; required for trialing. */
      trialEndsAt: z.iso.datetime().nullable(),
      currentPeriodEnd: z.iso.datetime().nullable(),
      notes: z.string().max(500).nullable(),
    })
    .nullable()
    .optional(),
});
export type AdminUserUpdate = z.infer<typeof AdminUserUpdateSchema>;

export const PlanRequestInputSchema = z.object({
  planId: z.enum(PLAN_IDS),
  interval: z.enum(BILLING_INTERVALS),
  message: z.string().trim().max(500).optional(),
});

// ---------------------------------------------------------------------------------------------
// Entitlements

export interface PlanLike {
  id: string;
  name: string;
  limits: unknown;
  features: unknown;
}

export interface SubscriptionLike {
  planId: string;
  status: SubscriptionStatus;
  trialEndsAt: Date | null;
  currentPeriodStart: Date;
  currentPeriodEnd: Date | null;
}

export interface Entitlements {
  /** 'admin' bypasses limits; 'plan' = trialing/active subscription; 'free' = no current plan. */
  source: 'admin' | 'plan' | 'free';
  planId: string | null;
  planName: string;
  status: SubscriptionStatus | 'none';
  trialEndsAt: Date | null;
  limits: PlanLimits;
  features: PlanFeatures;
  /** Start of the period audits are counted in. */
  periodStart: Date;
}

/** Calendar month start (UTC) — the usage window when no paid period exists. */
export function monthStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** A subscription grants its plan only while trialing (inside the trial) or active. */
export function subscriptionIsCurrent(sub: SubscriptionLike, now: Date): boolean {
  if (sub.status === 'active') return !sub.currentPeriodEnd || sub.currentPeriodEnd > now;
  if (sub.status === 'trialing') return !!sub.trialEndsAt && sub.trialEndsAt > now;
  return false;
}

export function resolveEntitlements(input: {
  isAdmin: boolean;
  subscription: SubscriptionLike | null;
  plan: PlanLike | null;
  freeTier: FreeTier;
  now: Date;
}): Entitlements {
  const { isAdmin, subscription: sub, plan, now } = input;
  if (isAdmin)
    return {
      source: 'admin',
      planId: null,
      planName: 'Admin',
      status: 'active',
      trialEndsAt: null,
      limits: { auditsPerMonth: null, storesPerMonth: null, historyDays: null },
      features: ALL_FEATURES,
      periodStart: monthStart(now),
    };
  if (sub && plan && sub.planId === plan.id && subscriptionIsCurrent(sub, now)) {
    const limits = PlanLimitsSchema.safeParse(plan.limits);
    const features = PlanFeaturesSchema.safeParse(plan.features);
    if (limits.success && features.success)
      return {
        source: 'plan',
        planId: plan.id,
        planName: plan.name,
        status: sub.status,
        trialEndsAt: sub.trialEndsAt,
        limits: limits.data,
        features: features.data,
        // Count usage per calendar month (also for yearly plans: monthly allowances).
        periodStart: monthStart(now),
      };
  }
  return {
    source: 'free',
    planId: null,
    planName: 'Free',
    status: sub
      ? subscriptionIsCurrent(sub, now)
        ? sub.status
        : sub.status === 'trialing'
          ? 'expired'
          : sub.status
      : 'none',
    trialEndsAt: sub?.trialEndsAt ?? null,
    limits: input.freeTier,
    features: FREE_FEATURES,
    periodStart: monthStart(now),
  };
}

export type UsageDecision =
  { ok: true } | { ok: false; code: 'PLAN_AUDIT_LIMIT' | 'PLAN_STORE_LIMIT'; message: string };

/** Can this account start an audit of `isNewStore` (a store not audited this period)? */
export function checkAuditAllowance(
  ent: Entitlements,
  usage: { auditsThisPeriod: number; storesThisPeriod: number },
  isNewStore: boolean,
): UsageDecision {
  const { auditsPerMonth, storesPerMonth } = ent.limits;
  if (auditsPerMonth != null && usage.auditsThisPeriod >= auditsPerMonth)
    return {
      ok: false,
      code: 'PLAN_AUDIT_LIMIT',
      message: `You have used all ${auditsPerMonth} audits included in your ${ent.planName} plan this month. Upgrade for more audits, or wait until next month.`,
    };
  if (isNewStore && storesPerMonth != null && usage.storesThisPeriod >= storesPerMonth)
    return {
      ok: false,
      code: 'PLAN_STORE_LIMIT',
      message: `Your ${ent.planName} plan covers ${storesPerMonth} store${storesPerMonth === 1 ? '' : 's'} per month. Upgrade to audit more stores.`,
    };
  return { ok: true };
}

/** Monthly-equivalent recurring revenue in minor units for one subscription (0 if not paying). */
export function monthlyRevenueCents(
  sub: Pick<SubscriptionLike, 'status'> & { interval: BillingInterval },
  plan: { priceMonthlyCents: number | null; priceYearlyCents: number | null },
): number {
  if (sub.status !== 'active') return 0;
  if (sub.interval === 'year')
    return plan.priceYearlyCents != null ? Math.round(plan.priceYearlyCents / 12) : 0;
  return plan.priceMonthlyCents ?? 0;
}

/**
 * Map a Stripe subscription status onto ours. `incomplete` (first payment pending) and
 * `unpaid` grant no plan; `paused` is treated as past due.
 */
export function mapStripeSubscriptionStatus(
  status: string,
): 'trialing' | 'active' | 'past_due' | 'canceled' | 'expired' {
  switch (status) {
    case 'trialing':
      return 'trialing';
    case 'active':
      return 'active';
    case 'canceled':
      return 'canceled';
    case 'incomplete_expired':
      return 'expired';
    default:
      // incomplete, past_due, unpaid, paused
      return 'past_due';
  }
}

/** Stripe zero-decimal currencies (amounts are not in cents). */
const ZERO_DECIMAL = new Set([
  'bif',
  'clp',
  'djf',
  'gnf',
  'jpy',
  'kmf',
  'krw',
  'mga',
  'pyg',
  'rwf',
  'ugx',
  'vnd',
  'vuv',
  'xaf',
  'xof',
  'xpf',
]);

/** Our prices are stored in minor units already; Stripe expects the same except zero-decimal. */
export function toStripeAmount(minorUnits: number, currency: string): number {
  return ZERO_DECIMAL.has(currency.toLowerCase()) ? Math.round(minorUnits / 100) : minorUnits;
}
