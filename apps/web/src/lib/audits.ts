import { MARKET_CODES } from '@storelens/analytics';
import 'server-only';
import type { Prisma } from '@storelens/db';
import {
  ACTIVE_AUDIT_STATUSES,
  ANON_RETENTION_DAYS,
  AUDIT_CACHE_TTL_MS,
  AUDIT_ERROR_MESSAGES,
  AUDIT_QUEUE,
  AUDIT_RATE_LIMITS,
  AuditStepsSchema,
  InvalidStoreUrlError,
  auditLiveness,
  auditRateLimitDecision,
  checkAuditAllowance,
  normalizeStoreUrl,
  type AuditErrorCode,
  type AuditStatusView,
  inactiveAccountMessage,
} from '@storelens/shared';
import { randomToken } from '@storelens/shared/server';
import { parseJsonColumnOr } from '@storelens/db';
import { hasValidClaim, newClaimToken, setClaimCookie } from './claim';
import { entitlementsFor, usageSince } from './billing';
import { db } from './db';
import { enqueueAudit } from './queue';
import { ApiError } from './request';

export interface CreateAuditParams {
  url: string;
  ipHash: string | null;
  userId: string | null;
  /** Admins are exempt from the per-account daily limit (never from the burst limit). */
  isAdmin?: boolean;
  /**
   * Bot protection is weak (production on Turnstile test keys): anonymous audits also share a
   * global hourly limit.
   */
  weakBotProtection?: boolean;
  notifyEmail?: string;
  force?: boolean;
  /** Market the store sells to (validated playbook code). */
  targetMarket?: string;
  additionalMarkets?: string[];
  marketShares?: Record<string, number>;
}

export interface CreateAuditResult {
  auditId: string;
  cached: boolean;
}

const ACTIVE_STATUSES = ACTIVE_AUDIT_STATUSES;

/**
 * Suspended accounts cannot audit; everyone else is held to their plan's monthly audits and
 * stores (see @storelens/shared billing). Throws a 403/402-style ApiError with an upgrade hint.
 */
async function enforcePlanAllowance(userId: string, domain: string): Promise<void> {
  const prisma = db();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, status: true },
  });
  if (!user) return;
  if (user.status !== 'active')
    throw new ApiError(
      403,
      `ACCOUNT_${user.status.toUpperCase()}`,
      inactiveAccountMessage(user.status),
    );
  const ent = await entitlementsFor(user);
  if (!ent) return;
  const [usage, store] = await Promise.all([
    usageSince(userId, ent.periodStart),
    prisma.store.findUnique({ where: { domain }, select: { id: true } }),
  ]);
  const decision = checkAuditAllowance(
    ent,
    { auditsThisPeriod: usage.audits, storesThisPeriod: usage.storeIds.size },
    !store || !usage.storeIds.has(store.id),
  );
  if (!decision.ok) throw new ApiError(402, decision.code, decision.message);
}

export type CacheReuse = 'reuse' | 'claim' | 'assign' | 'skip';

/**
 * Whether a cached audit can be handed to this requester. Handing out an audit the requester
 * cannot open sends them to a report that 404s, so in that case a new audit is created
 * instead (subject to the normal rate limits).
 * - reuse: they already have access (their own audit, or this browser holds its claim);
 * - claim: anonymous requester, audit unowned and unclaimed → give this browser the claim;
 * - assign: signed-in requester, audit unowned and unclaimed → make it theirs;
 * - skip: belongs to someone else.
 */
export function decideCacheReuse(
  cached: { userId: string | null; claimTokenHash: string | null },
  requester: { userId: string | null; holdsClaim: boolean },
): CacheReuse {
  if (requester.userId && cached.userId === requester.userId) return 'reuse';
  if (cached.userId) return 'skip';
  if (requester.holdsClaim) return 'reuse';
  if (cached.claimTokenHash) return 'skip';
  return requester.userId ? 'assign' : 'claim';
}

type CachedAudit = { id: string; userId: string | null; claimTokenHash: string | null };

/**
 * Pick the cached audit to hand out from the recent candidates (newest first): one the
 * requester can already open wins over a newer one belonging to someone else; otherwise the
 * newest unowned, unclaimed one. Pure (exported for tests).
 */
export function pickCachedAudit<T extends CachedAudit>(
  candidates: Array<T & { holdsClaim: boolean }>,
  userId: string | null,
): { audit: T; decision: CacheReuse } | null {
  const decided = candidates.map((c) => ({
    audit: c as T,
    decision: decideCacheReuse(c, { userId, holdsClaim: c.holdsClaim }),
  }));
  return (
    decided.find((d) => d.decision === 'reuse') ??
    decided.find((d) => d.decision === 'claim' || d.decision === 'assign') ??
    null
  );
}

async function tryReuseCachedAudit(
  cached: CachedAudit,
  decision: CacheReuse,
  userId: string | null,
): Promise<boolean> {
  if (decision === 'reuse') return true;
  if (decision === 'skip') return false;
  // Conditional updates: if another request claimed it in between, fall through to a new audit.
  const unowned = { id: cached.id, userId: null, claimTokenHash: null };
  if (decision === 'assign') {
    const res = await db().audit.updateMany({
      where: unowned,
      data: { userId, expiresAt: null },
    });
    return res.count === 1;
  }
  const claim = newClaimToken();
  const res = await db().audit.updateMany({ where: unowned, data: { claimTokenHash: claim.hash } });
  if (res.count !== 1) return false;
  await setClaimCookie(cached.id, claim.token);
  return true;
}

/**
 * Create (or reuse) an audit: normalize the URL, apply the anonymous rate limit (ADR-005),
 * honour the 24h cache (PRD §2.3), persist Store + Audit, set the claim cookie, and enqueue.
 */
export async function createAudit(params: CreateAuditParams): Promise<CreateAuditResult> {
  let normalized;
  try {
    normalized = normalizeStoreUrl(params.url);
  } catch (error) {
    if (error instanceof InvalidStoreUrlError)
      throw new ApiError(400, 'INVALID_URL', error.message);
    throw error;
  }
  const prisma = db();

  await enforceAuditRateLimits(params);

  // 24h cache per store (logged-in users may force a re-run). Finished audits and audits still
  // in line or running are reused (an audit waiting for a worker keeps its place, ADR-016);
  // expired and failed ones never are.
  const targetMarket =
    params.targetMarket && MARKET_CODES.includes(params.targetMarket)
      ? params.targetMarket
      : undefined;
  // Known markets only, without the main market or duplicates (max 5).
  const additionalMarkets = [
    ...new Set((params.additionalMarkets ?? []).filter((m) => MARKET_CODES.includes(m))),
  ]
    .filter((m) => m !== targetMarket)
    .slice(0, 5);
  // Shares only for the markets of this audit, rounded to one decimal; omitted when empty.
  const chosenMarkets = [...(targetMarket ? [targetMarket] : []), ...additionalMarkets];
  const shareEntries = Object.entries(params.marketShares ?? {})
    .map(([k, v]) => [k.toUpperCase(), Math.round(v * 10) / 10] as const)
    .filter(([k, v]) => chosenMarkets.includes(k) && v > 0);
  const marketShares = shareEntries.length > 0 ? Object.fromEntries(shareEntries) : undefined;
  const allowForce = Boolean(params.userId && params.force);
  if (!allowForce) {
    const now = Date.now();
    const recent = await prisma.audit.findMany({
      where: {
        store: { domain: normalized.domain },
        // A product/collection link is a different audit from the homepage one.
        entryUrl: normalized.entryUrl,
        createdAt: { gte: new Date(now - AUDIT_CACHE_TTL_MS) },
        OR: [
          { status: 'done' },
          {
            status: { in: [...ACTIVE_STATUSES] },
            createdAt: { gte: new Date(now - AUDIT_QUEUE.expireAfterMs) },
          },
        ],
      },
      orderBy: { createdAt: 'desc' },
      // A popular store may be audited by several visitors a day; look past the newest one.
      take: 10,
      select: { id: true, claimTokenHash: true, userId: true },
    });
    const withClaims = await Promise.all(
      recent.map(async (a) => ({ ...a, holdsClaim: await hasValidClaim(a.id, a.claimTokenHash) })),
    );
    const pick = pickCachedAudit(withClaims, params.userId);
    if (pick && (await tryReuseCachedAudit(pick.audit, pick.decision, params.userId))) {
      // The market only changes the advice shown, so a cached audit adopts the new choice.
      if (targetMarket)
        await prisma.audit.update({
          where: { id: pick.audit.id },
          data: { targetMarket, additionalMarkets, ...(marketShares ? { marketShares } : {}) },
        });
      return { auditId: pick.audit.id, cached: true };
    }
  }

  // Plan allowance (signed-in customers): only a newly created audit counts against it.
  if (params.userId && !params.isAdmin)
    await enforcePlanAllowance(params.userId, normalized.domain);

  const store = await prisma.store.upsert({
    where: { domain: normalized.domain },
    create: { url: normalized.url, domain: normalized.domain },
    update: { url: normalized.url },
  });

  const claim = params.userId ? null : newClaimToken();
  const data: Prisma.AuditUncheckedCreateInput = {
    storeId: store.id,
    userId: params.userId,
    shareToken: randomToken(24),
    claimTokenHash: claim?.hash ?? null,
    ipHash: params.ipHash,
    notifyEmail: params.notifyEmail ?? null,
    targetMarket: targetMarket ?? null,
    additionalMarkets,
    ...(marketShares ? { marketShares } : {}),
    entryUrl: normalized.entryUrl,
    expiresAt: params.userId ? null : new Date(Date.now() + ANON_RETENTION_DAYS * 24 * 3600 * 1000),
    steps: [],
  };
  const audit = await prisma.audit.create({ data });

  if (claim) await setClaimCookie(audit.id, claim.token);

  try {
    const jobId = await enqueueAudit(audit.id);
    await prisma.audit.update({ where: { id: audit.id }, data: { jobId: jobId ?? null } });
  } catch (error) {
    await prisma.audit.update({
      where: { id: audit.id },
      data: {
        status: 'failed',
        errorCode: 'INTERNAL',
        errorMessage: 'Could not queue the audit (queue unavailable).',
      },
    });
    console.error('[audits] enqueue failed', error);
    throw new ApiError(
      503,
      'QUEUE_UNAVAILABLE',
      'Our audit service is busy right now. Please try again in a minute.',
    );
  }

  return { auditId: audit.id, cached: false };
}

/**
 * Rate limits (shared policy in @storelens/shared/rate-limit): per-IP burst for everyone, at most
 * 3 audits waiting or running per account or anonymous IP, 3/day for anonymous IPs, 25/day per
 * account (admins exempt from the last three). Counts come from the Audit table (ADR-005) so no
 * extra infrastructure sits on the hot path.
 */
async function enforceAuditRateLimits(params: CreateAuditParams): Promise<void> {
  if (!params.ipHash)
    throw new ApiError(400, 'NO_CLIENT_IP', 'Could not determine your network address.');
  const prisma = db();
  const now = Date.now();
  const burstSince = new Date(now - AUDIT_RATE_LIMITS.ipBurst.windowMs);
  const daySince = new Date(now - AUDIT_RATE_LIMITS.dayMs);
  const hourSince = new Date(now - AUDIT_RATE_LIMITS.hourMs);
  const countGlobal = !params.userId && Boolean(params.weakBotProtection);
  // Audits this requester has in line or running (the expired ones the worker will skip excluded).
  const activeWhere = {
    status: { in: [...ACTIVE_STATUSES] },
    createdAt: { gte: new Date(now - AUDIT_QUEUE.expireAfterMs) },
    ...(params.userId ? { userId: params.userId } : { ipHash: params.ipHash, userId: null }),
  };
  const [ipBurst, active, daily, anonymousGlobalHour] = await Promise.all([
    prisma.audit.count({ where: { ipHash: params.ipHash, createdAt: { gte: burstSince } } }),
    params.isAdmin ? Promise.resolve(undefined) : prisma.audit.count({ where: activeWhere }),
    params.userId
      ? prisma.audit.count({ where: { userId: params.userId, createdAt: { gte: daySince } } })
      : prisma.audit.count({
          where: { ipHash: params.ipHash, userId: null, createdAt: { gte: daySince } },
        }),
    countGlobal
      ? prisma.audit.count({ where: { userId: null, createdAt: { gte: hourSince } } })
      : Promise.resolve(undefined),
  ]);
  const decision = auditRateLimitDecision(
    params.userId
      ? { ipBurst, active, accountDay: daily }
      : { ipBurst, active, anonymousDay: daily, anonymousGlobalHour },
    { authenticated: Boolean(params.userId), admin: Boolean(params.isAdmin) },
  );
  if (!decision.ok) {
    throw new ApiError(429, decision.code, decision.message, {
      limit: decision.limit,
      retryAfterSeconds: decision.retryAfterSeconds,
    });
  }
}

/**
 * Status payload for the live progress screen (ADR-004). An audit waiting for a worker is never
 * failed for waiting (ADR-016): past AUDIT_QUEUE.delayedAfterMs it is reported as delayed (still
 * in line) and only after AUDIT_QUEUE.expireAfterMs with no live worker is it failed as STALLED.
 */
export async function getAuditStatus(auditId: string): Promise<AuditStatusView | null> {
  let audit = await db().audit.findUnique({ where: { id: auditId }, include: { store: true } });
  if (!audit) return null;
  let now = Date.now();
  // Lazy expiry: works even when no worker runs for a day (the worker's reconciler does the same).
  if (auditLiveness(audit, now) === 'expired') {
    await db().audit.updateMany({
      where: {
        id: auditId,
        status: { in: [...ACTIVE_STATUSES] },
        createdAt: { lt: new Date(now - AUDIT_QUEUE.expireAfterMs) },
        // Never fail an audit a worker is running.
        OR: [
          { lastHeartbeatAt: null },
          { lastHeartbeatAt: { lt: new Date(now - AUDIT_QUEUE.heartbeatStaleMs) } },
        ],
      },
      data: {
        status: 'failed',
        errorCode: 'STALLED',
        errorMessage: AUDIT_ERROR_MESSAGES.STALLED,
        finishedAt: new Date(now),
      },
    });
    audit = await db().audit.findUnique({ where: { id: auditId }, include: { store: true } });
    if (!audit) return null;
    now = Date.now();
  }
  const code = (audit.errorCode as AuditErrorCode | null) ?? null;
  return {
    id: audit.id,
    status: audit.status,
    progress: audit.progress,
    steps: parseJsonColumnOr(AuditStepsSchema, audit.steps, []),
    errorCode: code,
    errorMessage: code ? (AUDIT_ERROR_MESSAGES[code] ?? audit.errorMessage) : null,
    isLimited: audit.isLimited,
    entryUrl: audit.entryUrl ?? null,
    store: {
      url: audit.store.url,
      domain: audit.store.domain,
      platform: audit.store.platform,
      themeName: audit.store.themeName,
    },
    createdAt: audit.createdAt.toISOString(),
    finishedAt: audit.finishedAt?.toISOString() ?? null,
    pdfStatus: audit.pdfStatus,
    delayed: auditLiveness(audit, now) === 'delayed',
  };
}
