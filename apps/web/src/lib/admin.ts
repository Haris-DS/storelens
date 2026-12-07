import 'server-only';
import {
  RETENTION_STATUS_KEY,
  isRetentionOverdue,
  isStaff,
  isSuperAdmin,
  parseRetentionStatus,
  type RetentionStatus,
} from '@storelens/shared';
import { redirect } from 'next/navigation';
import { currentUser, type CurrentUser } from './auth';
import { db } from './db';

/** Server-component guard for /admin (PRD §6). Non-admins are redirected, never shown a 403. */
export async function requireAdmin(): Promise<CurrentUser> {
  const user = await currentUser();
  if (!user) redirect('/login?next=/admin');
  // A suspended staff account loses admin access until reactivated.
  if (!isStaff(user.role) || user.status !== 'active') redirect('/dashboard');
  return user;
}

/** Owner-only pages (payments, pricing, settings, subscribers, staff roles). */
export async function requireSuperAdmin(): Promise<CurrentUser> {
  const user = await requireAdmin();
  if (!isSuperAdmin(user.role)) redirect('/admin');
  return user;
}

const DAY_MS = 24 * 3600 * 1000;

export async function loadOverviewStats() {
  const prisma = db();
  const since = new Date(Date.now() - 7 * DAY_MS);
  const [total, last7, done7, failed7, leadsNew, costs, avgDuration] = await Promise.all([
    prisma.audit.count(),
    prisma.audit.count({ where: { createdAt: { gte: since } } }),
    prisma.audit.count({ where: { createdAt: { gte: since }, status: 'done' } }),
    prisma.audit.count({ where: { createdAt: { gte: since }, status: 'failed' } }),
    prisma.lead.count({ where: { status: 'new' } }),
    prisma.audit.aggregate({
      where: { createdAt: { gte: since } },
      _sum: { llmCostCents: true, apiCostCents: true },
      _avg: { llmCostCents: true },
    }),
    prisma.$queryRaw<
      Array<{ avg_seconds: number | null }>
    >`SELECT AVG(EXTRACT(EPOCH FROM ("finishedAt" - "startedAt"))) AS avg_seconds FROM "Audit" WHERE status = 'done' AND "finishedAt" IS NOT NULL AND "startedAt" IS NOT NULL AND "createdAt" >= ${since}`,
  ]);
  const finished = done7 + failed7;
  return {
    total,
    last7,
    done7,
    failed7,
    leadsNew,
    llmCostCents7: costs._sum.llmCostCents ?? 0,
    avgLlmCostCents: costs._avg.llmCostCents ?? 0,
    successRate: finished > 0 ? Math.round((done7 / finished) * 100) : null,
    avgSeconds: avgDuration[0]?.avg_seconds ?? null,
  };
}

export interface FailedAuditRow {
  id: string;
  createdAt: Date;
  errorCode: string | null;
  errorMessage: string | null;
  steps: unknown;
  store: { domain: string; url: string; platform: string };
}

export interface FailedAudits {
  failed: FailedAuditRow[];
  byCode: Array<{ errorCode: string | null; count: number }>;
}

export async function loadFailedAudits(): Promise<FailedAudits> {
  const prisma = db();
  const since = new Date(Date.now() - 30 * DAY_MS);
  const [failed, grouped] = await Promise.all([
    prisma.audit.findMany({
      where: { status: 'failed' },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        createdAt: true,
        errorCode: true,
        errorMessage: true,
        steps: true,
        store: { select: { domain: true, url: true, platform: true } },
      },
    }),
    prisma.audit.groupBy({
      by: ['errorCode'],
      where: { status: 'failed', createdAt: { gte: since } },
      _count: { _all: true },
      orderBy: { _count: { errorCode: 'desc' } },
    }),
  ]);
  return { failed, byCode: grouped.map((g) => ({ errorCode: g.errorCode, count: g._count._all })) };
}

/** Last run of the worker's daily retention clean-up (recorded by the worker). */
export async function loadRetentionStatus(): Promise<{
  status: RetentionStatus | null;
  overdue: boolean;
}> {
  const row = await db()
    .platformSetting.findUnique({ where: { key: RETENTION_STATUS_KEY } })
    .catch(() => null);
  const status = row ? parseRetentionStatus(row.value) : null;
  return { status, overdue: isRetentionOverdue(status, new Date()) };
}

export function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(cents >= 100 ? 2 : 3)}`;
}

export function formatDate(d: Date): string {
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
