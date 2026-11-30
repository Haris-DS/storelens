import { NextResponse } from 'next/server';
import { z } from 'zod';
import { Prisma } from '@storelens/db';
import { UpliftRangeSchema, isStaff } from '@storelens/shared';
import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { apiError, handle, parseBody } from '@/lib/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** `null` clears the override so the code range (if any) applies again. */
const Body = z.object({ uplift: UpliftRangeSchema.nullable() });

/**
 * PUT /api/admin/checks/:id/uplift — admin override of a check's sourced uplift range
 * (Phase 2, B1). Overrides survive registry re-syncs; they still require a source.
 */
export function PUT(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handle(async () => {
    const user = await currentUser();
    if (!user || !isStaff(user.role)) return apiError(404, 'NOT_FOUND', 'Not found.');
    const { id } = await ctx.params;
    const { uplift } = await parseBody(req, Body);
    const updated = await db()
      .checkDefinition.update({
        where: { id },
        data: { upliftOverride: uplift ?? Prisma.DbNull },
        select: { id: true, upliftOverride: true },
      })
      .catch(() => null);
    if (!updated) return apiError(404, 'NOT_FOUND', 'Check not found.');
    return NextResponse.json({ ok: true, upliftOverride: updated.upliftOverride });
  });
}
