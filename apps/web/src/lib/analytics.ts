import 'server-only';
import { cache } from 'react';
import {
  buildAnalyticsSnapshot,
  buildDemographicsSnapshot,
  demoAnalytics,
  demoDemographics,
  type AnalyticsSnapshot,
  type DemographicsSnapshot,
  type ParsedRangeQuery,
} from '@storelens/analytics';
import type { Platform } from '@storelens/shared';
import { canViewStore } from './access';
import { db } from './db';

/** Public demo workspace: no database row, no sign-in, always demo data. */
export const DEMO_STORE_ID = 'demo';

export interface DashboardStore {
  id: string;
  domain: string;
  url: string;
  platform: Platform;
  currency: string;
  isDemo: boolean;
  /**
   * Whose audits this viewer may list: their own, or every audit for admins. Other users may
   * have audited the same store; their audits are never shown.
   */
  auditScope: { userId: string } | 'all' | 'none';
  /** Latest finished audit (for Overview / Theme Audit), if any. */
  latestAudit: { id: string; overallScore: number | null; finishedAt: Date | null } | null;
}

const DEMO_STORE: DashboardStore = {
  id: DEMO_STORE_ID,
  domain: 'demo-store.example',
  url: 'https://demo-store.example',
  platform: 'shopify',
  currency: 'USD',
  isDemo: true,
  auditScope: 'none',
  latestAudit: null,
};

export type StoreLookup =
  | { ok: true; store: DashboardStore }
  | { ok: false; status: 401 | 404; code: string; message: string };

/**
 * Resolve the store a dashboard URL points at, enforcing access: the demo store is public;
 * real stores need their owner (or an admin). Viewing never claims a store.
 * Cached per request so layout + page share one lookup.
 */
export const loadDashboardStore = cache(async (storeId: string): Promise<StoreLookup> => {
  if (storeId === DEMO_STORE_ID) return { ok: true, store: DEMO_STORE };
  const access = await canViewStore(storeId);
  if (!access.allowed)
    return { ok: false, status: access.status, code: access.code, message: access.message };
  const auditScope = access.role === 'admin' ? ('all' as const) : { userId: access.userId };
  const store = await db().store.findUnique({
    where: { id: storeId },
    select: {
      id: true,
      domain: true,
      url: true,
      platform: true,
      currency: true,
      metrics: { select: { currency: true } },
      audits: {
        where: {
          status: 'done',
          kind: 'standard',
          ...(auditScope === 'all' ? {} : { userId: auditScope.userId }),
        },
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: { id: true, overallScore: true, finishedAt: true },
      },
    },
  });
  if (!store) return { ok: false, status: 404, code: 'NOT_FOUND', message: 'Store not found.' };
  return {
    ok: true,
    store: {
      id: store.id,
      domain: store.domain,
      url: store.url,
      platform: store.platform,
      currency: store.metrics?.currency ?? store.currency ?? 'USD',
      isDemo: false,
      auditScope,
      latestAudit: store.audits[0] ?? null,
    },
  };
});

/**
 * Analytics for a store. Phase 1: every store gets deterministic demo data seeded by its id
 * (labelled "Demo data" in the UI), generated in US dollars like every amount StoreLens shows
 * (ADR-017). Phase 2 swaps in the connected GA4 / Shopify Admin / WooCommerce provider here;
 * the snapshot shape — and therefore every page — stays the same, and real amounts in another
 * currency must be converted with lib/fx.ts first.
 */
export function getAnalytics(store: DashboardStore, q: ParsedRangeQuery): AnalyticsSnapshot {
  return buildAnalyticsSnapshot(
    demoAnalytics({ seed: store.id, range: q.range, compare: q.compare, currency: 'USD' }),
  );
}

export function getDemographics(store: DashboardStore, q: ParsedRangeQuery): DemographicsSnapshot {
  return buildDemographicsSnapshot(
    demoDemographics({ seed: store.id, range: q.range, currency: 'USD' }),
  );
}
