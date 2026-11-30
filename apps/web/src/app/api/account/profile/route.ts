import { NextResponse } from 'next/server';
import { InvalidStoreUrlError, normalizeStoreUrl, ProfileUpdateSchema } from '@storelens/shared';
import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { apiError, handle, parseBody } from '@/lib/request';
import { createServerSupabase } from '@/lib/supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** PUT /api/account/profile — update first/last name, phone and store URL. */
export function PUT(req: Request): Promise<Response> {
  return handle(async () => {
    const user = await currentUser();
    if (!user) return apiError(401, 'SIGN_IN_REQUIRED', 'Sign in first.');
    const input = await parseBody(req, ProfileUpdateSchema);
    let storeUrl: string;
    try {
      storeUrl = normalizeStoreUrl(input.storeUrl).url;
    } catch (e) {
      if (e instanceof InvalidStoreUrlError) return apiError(400, 'INVALID_STORE_URL', e.message);
      throw e;
    }
    const name = `${input.firstName} ${input.lastName}`;
    await db().user.update({
      where: { id: user.id },
      data: {
        firstName: input.firstName,
        lastName: input.lastName,
        name,
        phone: input.phone,
        storeUrl,
      },
    });
    // Keep the auth profile in step (best effort; our database is the source of truth).
    const supabase = await createServerSupabase();
    await supabase?.auth
      .updateUser({
        data: {
          first_name: input.firstName,
          last_name: input.lastName,
          full_name: name,
          phone: input.phone,
          store_url: storeUrl,
        },
      })
      .catch(() => undefined);
    return NextResponse.json({ ok: true, storeUrl });
  });
}
