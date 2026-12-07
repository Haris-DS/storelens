import 'server-only';
import { isStaff } from '@storelens/shared';
import { isStoreOwner } from './access';
import { currentUser } from './auth';
import { ownerAccess } from './billing';
import { hasValidClaim } from './claim';
import { db } from './db';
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
  return buildReportData(audit, viewer, {
    storeOwner,
    features,
    paid,
    unlocked: audit.claimedAt !== null,
  });
}
