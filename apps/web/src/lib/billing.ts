import 'server-only';
import { cache } from 'react';
import {
  currencyFormatOptions,
  DEFAULT_FREE_TIER,
  DEFAULT_SIGNUP,
  FreeTierSchema,
  PlanFeaturesSchema,
  PlanHighlightsSchema,
  PlanLimitsSchema,
  SignupSettingSchema,
  resolveEntitlements,
  type Entitlements,
  type FreeTier,
  type PlanFeatures,
  type PlanLimits,
  type SignupSetting,
  isStaff,
} from '@storelens/shared';
import { db } from './db';

/**
 * Plans, settings and entitlements (server side). All commercial configuration is read from
 * the database (edited in /admin); nothing here hard-codes a price.
 */

export interface PlanView {
  id: string;
  name: string;
  tagline: string;
  description: string;
  sortOrder: number;
  priceMonthlyCents: number | null;
  priceYearlyCents: number | null;
  currency: string;
  limits: PlanLimits;
  features: PlanFeatures;
  highlights: string[];
  highlighted: boolean;
  active: boolean;
  stripePriceMonthlyId: string | null;
  stripePriceYearlyId: string | null;
}

type PlanRow = Awaited<ReturnType<ReturnType<typeof db>['plan']['findMany']>>[number];

function toPlanView(p: PlanRow): PlanView | null {
  const limits = PlanLimitsSchema.safeParse(p.limits);
  const features = PlanFeaturesSchema.safeParse(p.features);
  if (!limits.success || !features.success) return null;
  return {
    id: p.id,
    name: p.name,
    tagline: p.tagline,
    description: p.description,
    sortOrder: p.sortOrder,
    priceMonthlyCents: p.priceMonthlyCents,
    priceYearlyCents: p.priceYearlyCents,
    currency: p.currency,
    limits: limits.data,
    features: features.data,
    highlights: PlanHighlightsSchema.safeParse(p.highlights).data ?? [],
    highlighted: p.highlighted,
    active: p.active,
    stripePriceMonthlyId: p.stripePriceMonthlyId,
    stripePriceYearlyId: p.stripePriceYearlyId,
  };
}

/** Plans ordered for display. `activeOnly` for public pricing. Empty if the DB is unreachable. */
export async function getPlans(activeOnly = true): Promise<PlanView[]> {
  try {
    const rows = await db().plan.findMany({
      where: activeOnly ? { active: true } : undefined,
      orderBy: { sortOrder: 'asc' },
    });
    return rows.map(toPlanView).filter((p): p is PlanView => p !== null);
  } catch {
    return [];
  }
}

async function setting<T>(
  key: string,
  parse: (v: unknown) => T | undefined,
  fallback: T,
): Promise<T> {
  const row = await db()
    .platformSetting.findUnique({ where: { key } })
    .catch(() => null);
  return (row ? parse(row.value) : undefined) ?? fallback;
}

export function getSignupSetting(): Promise<SignupSetting> {
  return setting('signup', (v) => SignupSettingSchema.safeParse(v).data, DEFAULT_SIGNUP);
}

export function getFreeTier(): Promise<FreeTier> {
  return setting('freeTier', (v) => FreeTierSchema.safeParse(v).data, DEFAULT_FREE_TIER);
}

/** Give a brand-new account the configured trial (no-op when trials are switched off). */
export async function startSignupTrial(userId: string, now = new Date()): Promise<void> {
  const s = await getSignupSetting();
  if (!s.planId || s.trialDays <= 0) return;
  await db().subscription.upsert({
    where: { userId },
    create: {
      userId,
      planId: s.planId,
      status: 'trialing',
      trialEndsAt: new Date(now.getTime() + s.trialDays * 86_400_000),
      currentPeriodStart: now,
    },
    update: {},
  });
}

/** Entitlements for a user (admins unlimited). Cached per request. */
export const entitlementsFor = cache(
  async (user: { id: string; role: string } | null): Promise<Entitlements | null> => {
    if (!user) return null;
    const now = new Date();
    if (isStaff(user.role))
      return resolveEntitlements({
        isAdmin: true,
        subscription: null,
        plan: null,
        freeTier: DEFAULT_FREE_TIER,
        now,
      });
    const [sub, freeTier] = await Promise.all([
      db().subscription.findUnique({ where: { userId: user.id }, include: { plan: true } }),
      getFreeTier(),
    ]);
    return resolveEntitlements({
      isAdmin: false,
      subscription: sub,
      plan: sub?.plan ?? null,
      freeTier,
      now,
    });
  },
);

/** Audits and distinct stores this user started in the current period. */
export async function usageSince(
  userId: string,
  since: Date,
): Promise<{ audits: number; storeIds: Set<string> }> {
  const rows = await db().audit.findMany({
    where: { userId, createdAt: { gte: since } },
    select: { storeId: true },
  });
  return { audits: rows.length, storeIds: new Set(rows.map((r) => r.storeId)) };
}

/** Feature switches of an audit owner (free features for anonymous audits). */
/** Report access for an audit's owner: plan features, and whether they are on a paid plan. */
export async function ownerAccess(
  userId: string | null,
): Promise<{ features: PlanFeatures; paid: boolean }> {
  if (!userId)
    return {
      features: { pdfExport: false, demographics: false, markets: false, revenueEstimates: false },
      paid: false,
    };
  const owner = await db().user.findUnique({
    where: { id: userId },
    select: { id: true, role: true },
  });
  const ent = await entitlementsFor(owner);
  return {
    features: ent?.features ?? {
      pdfExport: false,
      demographics: false,
      markets: false,
      revenueEstimates: false,
    },
    paid: Boolean(ent && ent.source !== 'free'),
  };
}

export async function featuresForOwner(userId: string | null): Promise<PlanFeatures> {
  if (!userId)
    return { pdfExport: false, demographics: false, markets: false, revenueEstimates: false };
  const owner = await db().user.findUnique({
    where: { id: userId },
    select: { id: true, role: true },
  });
  const ent = await entitlementsFor(owner);
  return (
    ent?.features ?? {
      pdfExport: false,
      demographics: false,
      markets: false,
      revenueEstimates: false,
    }
  );
}

/**
 * "$49" / "EUR 490" / null when not set. Prices and payments are what a customer is charged, so
 * they are never converted; a currency other than USD shows its ISO code, not its sign (ADR-017).
 */
export function formatPrice(cents: number | null, currency: string): string | null {
  if (cents == null) return null;
  try {
    return new Intl.NumberFormat('en-US', {
      ...currencyFormatOptions(currency),
      maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
    }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}
