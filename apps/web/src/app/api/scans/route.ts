import { NextResponse } from 'next/server';
import { z } from 'zod';
import { toJsonValue } from '@storelens/db';
import { analyzeCatalog } from '@storelens/shared';
import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { allowRequest } from '@/lib/memory-rate-limit';
import { apiError, handle, parseBody } from '@/lib/request';
import { StoreScanError, scanStore } from '@/lib/store-scan';
import { MAX_TRACKED_STORES, SCANS_KEPT_PER_STORE } from '@/lib/store-scans';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const Input = z.object({ url: z.string().trim().min(3).max(300) });

/**
 * POST /api/scans — scan a store's public catalogue (products, prices, discounts, stock,
 * collections) and save it, so later scans of the same store show what changed.
 */
export function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const user = await currentUser();
    if (!user) return apiError(401, 'SIGN_IN_REQUIRED', 'Sign in to scan stores.');
    if (user.status === 'suspended')
      return apiError(403, 'ACCOUNT_SUSPENDED', 'Your account is suspended.');
    const { url } = await parseBody(req, Input);
    if (!allowRequest(`scan:${user.id}`, 10, 3_600_000))
      return apiError(429, 'RATE_LIMITED', 'You can run 10 scans an hour. Try again later.', {
        retryAfterSeconds: 600,
      });

    let result;
    try {
      result = await scanStore(url);
    } catch (error) {
      if (error instanceof StoreScanError)
        return apiError(error.code === 'UNREACHABLE' ? 502 : 422, error.code, error.message);
      throw error;
    }

    const prisma = db();
    const tracked = await prisma.storeScan.findMany({
      where: { userId: user.id },
      distinct: ['domain'],
      select: { domain: true },
    });
    if (tracked.length >= MAX_TRACKED_STORES && !tracked.some((t) => t.domain === result.domain))
      return apiError(
        409,
        'TOO_MANY_STORES',
        `You can track up to ${MAX_TRACKED_STORES} stores. Delete one to add another.`,
      );

    const scan = await prisma.storeScan.create({
      data: {
        userId: user.id,
        domain: result.domain,
        origin: result.origin,
        productCount: result.products.length,
        truncated: result.truncated,
        summary: toJsonValue(analyzeCatalog(result.products, result.collections)),
        products: toJsonValue(result.products),
        collections: toJsonValue(result.collections),
      },
      select: { id: true },
    });

    const old = await prisma.storeScan.findMany({
      where: { userId: user.id, domain: result.domain },
      orderBy: { scannedAt: 'desc' },
      skip: SCANS_KEPT_PER_STORE,
      select: { id: true },
    });
    if (old.length)
      await prisma.storeScan.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });

    return NextResponse.json({ id: scan.id }, { status: 201 });
  });
}
