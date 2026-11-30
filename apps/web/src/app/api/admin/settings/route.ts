import { NextResponse } from 'next/server';
import { z } from 'zod';
import { FreeTierSchema, SignupSettingSchema } from '@storelens/shared';
import { superAdminOrNull } from '@/lib/admin-billing';
import { db } from '@/lib/db';
import { apiError, handle, parseBody } from '@/lib/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const Body = z.object({ signup: SignupSettingSchema, freeTier: FreeTierSchema });

/** PUT /api/admin/settings — trial for new accounts and free-tier limits. */
export function PUT(req: Request): Promise<Response> {
  return handle(async () => {
    if (!(await superAdminOrNull())) return apiError(404, 'NOT_FOUND', 'Not found.');
    const input = await parseBody(req, Body);
    const prisma = db();
    await prisma.$transaction([
      prisma.platformSetting.upsert({
        where: { key: 'signup' },
        create: { key: 'signup', value: input.signup },
        update: { value: input.signup },
      }),
      prisma.platformSetting.upsert({
        where: { key: 'freeTier' },
        create: { key: 'freeTier', value: input.freeTier },
        update: { value: input.freeTier },
      }),
    ]);
    return NextResponse.json({ ok: true });
  });
}
