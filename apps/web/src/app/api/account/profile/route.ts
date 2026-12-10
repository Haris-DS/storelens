import { NextResponse } from 'next/server';
import { ProfileUpdateSchema } from '@storelens/shared';
import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { decideProfileStoreUrl } from '@/lib/profile';
import { apiError, handle, parseBody } from '@/lib/request';
import { createServerSupabase } from '@/lib/supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * PUT /api/account/profile — update first/last name, phone and store URL. The store URL is
 * required for customers and optional for staff (decided from the server-side role).
 */
export function PUT(req: Request): Promise<Response> {
  return handle(async () => {
    const user = await currentUser();
    if (!user) return apiError(401, 'SIGN_IN_REQUIRED', 'Sign in first.');
    const input = await parseBody(req, ProfileUpdateSchema);
    const decision = decideProfileStoreUrl(input.storeUrl, user.role);
    if (!decision.ok) {
      // Same shape as a schema error, so the form shows it like any other field message.
      if (decision.code === 'STORE_URL_REQUIRED')
        return apiError(400, 'VALIDATION_ERROR', 'Invalid request.', {
          formErrors: [],
          fieldErrors: { storeUrl: [decision.message] },
        });
      return apiError(400, 'INVALID_STORE_URL', decision.message);
    }
    const { storeUrl } = decision;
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
    // Keep the auth profile in step (best effort; our database is the source of truth). If this
    // fails, nothing comes back: the sign-in sync fills only empty fields, never a staff store
    // URL (see syncUser), and customers cannot save an empty one.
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
