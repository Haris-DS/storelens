import { NextResponse } from 'next/server';
import { PasswordResetRequestSchema } from '@storelens/shared';
import { env } from '@/lib/env';
import { ApiError, handle, parseBody } from '@/lib/request';
import { createServerSupabase } from '@/lib/supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/reset — email a password-reset link. Always answers OK (no account
 * enumeration); the link signs the user in and lands on /account/password to set a new one.
 */
export function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const input = await parseBody(req, PasswordResetRequestSchema);
    const supabase = await createServerSupabase();
    if (!supabase)
      throw new ApiError(503, 'AUTH_NOT_CONFIGURED', 'Password reset is not available yet.');
    const callback = new URL('/auth/callback', env().NEXT_PUBLIC_APP_URL);
    callback.searchParams.set('next', '/account/password');
    const { error } = await supabase.auth.resetPasswordForEmail(input.email, {
      redirectTo: callback.toString(),
    });
    if (error && /rate limit|too many/i.test(error.message))
      throw new ApiError(
        429,
        'RATE_LIMITED',
        'Too many requests. Please wait a minute and try again.',
      );
    return NextResponse.json({ ok: true });
  });
}
