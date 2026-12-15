import 'server-only';
import { cache } from 'react';
import { isStaff } from '@storelens/shared';
import { isStoreOwner } from './access';
import { currentUser } from './auth';
import { ownerAccess } from './billing';
import { hasValidClaim } from './claim';
import { db } from './db';
import { getUsdRates, usdRatesFor } from './fx';
import { buildReportData, type ReportData, type ViewerRole } from './report-data';

export type { ReportData, ViewerRole } from './report-data';

async function resolveViewer(
  audit: { id: string; userId: string | null; claimTokenHash: string | null },
  viaShareToken: boolean,
): Promise<ViewerRole> {
  const user = await currentUser();
  if (isStaff(user?.role)) return 'admin';
  if (user && audit.userId === user.id) return 'owner';
  if (viaShareToken) return 'share';
  if (!audit.userId && (await hasValidClaim(audit.id, audit.claimTokenHash))) return 'creator';
  return 'none';
}

/**
 * Cheap check run before a report page streams: the audit id, status and store domain when the
 * viewer may see the report, else null. Doing it first lets a missing or private report answer
 * with a real 404 (the HTTP status is fixed once streaming starts). Memoized per request, so
 * generateMetadata and the page share one query.
 */
export const reportAccess = cache(
  async (
    by: 'auditId' | 'shareToken',
    key: string,
  ): Promise<{ id: string; status: string; domain: string } | null> => {
    const audit = await db().audit.findFirst({
      where: by === 'auditId' ? { id: key } : { shareToken: key, isPublic: true },
      select: {
        id: true,
        status: true,
        userId: true,
        claimTokenHash: true,
        store: { select: { domain: true } },
      },
    });
    if (!audit) return null;
    if ((await resolveViewer(audit, by === 'shareToken')) === 'none') return null;
    return { id: audit.id, status: audit.status, domain: audit.store.domain };
  },
);

/**
 * Load a report by audit id (owner/admin/creator) or by share token (read-only, full).
 * Returns null when the viewer may not see it (callers render 404 — no existence leak).
 */
export async function loadReport(
  params: { auditId: string } | { shareToken: string },
): Promise<ReportData | null> {
  const prisma = db();
  const user = await currentUser();
  const audit = await prisma.audit.findFirst({
    where:
      'auditId' in params
        ? { id: params.auditId }
        : { shareToken: params.shareToken, isPublic: true },
    include: {
      store: { include: { metrics: true } },
      documents: { select: { type: true, status: true, url: true } },
      pages: {
        select: {
          pageType: true,
          device: true,
          url: true,
          finalUrl: true,
          screenshotUrls: true,
          metrics: true,
        },
      },
      findings: {
        orderBy: [{ priorityScore: 'desc' }, { impact: 'desc' }],
        include: {
          check: { select: { uplift: true, upliftOverride: true } },
          ...(user ? { progress: { where: { userId: user.id }, select: { state: true } } } : {}),
        },
      },
    },
  });
  if (!audit) return null;
  const viewer = await resolveViewer(audit, 'shareToken' in params);
  if (viewer === 'none') return null;
  const storeOwner = viewer === 'owner' ? await isStoreOwner(audit.storeId) : false;
  const { features, paid } = await ownerAccess(audit.userId);
  // The experiment form in the private report takes any currency. Everyone else needs rates only
  // when the store's metrics are in a currency other than (or pegged to) USD.
  const estimates = viewer === 'admin' || (viewer === 'owner' && features.revenueEstimates);
  const rates = estimates ? await getUsdRates() : await usdRatesFor(audit.store.metrics?.currency);
  return buildReportData(audit, viewer, {
    storeOwner,
    features,
    paid,
    unlocked: audit.claimedAt !== null,
    rates,
  });
}
