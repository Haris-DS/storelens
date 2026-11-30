import { NextResponse } from 'next/server';
import { PasswordChangeSchema } from '@storelens/shared';
import { currentUser } from '@/lib/auth';
import { ApiError, apiError, handle, parseBody } from '@/lib/request';
import { createServerSupabase } from '@/lib/supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/account/password — set a new password for the signed-in user (also after a reset link). */
export function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const user = await currentUser();
    if (!user) return apiError(401, 'SIGN_IN_REQUIRED', 'Sign in first.');
    const input = await parseBody(req, PasswordChangeSchema);
    const supabase = await createServerSupabase();
    if (!supabase) throw new ApiError(503, 'AUTH_NOT_CONFIGURED', 'Not available.');
    const { error } = await supabase.auth.updateUser({ password: input.password });
    if (error) throw new ApiError(400, 'PASSWORD_CHANGE_FAILED', error.message);
    return NextResponse.json({ ok: true });
  });
}
