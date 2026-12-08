import { NextResponse } from 'next/server';
import { isStaff, PasswordLoginInputSchema } from '@storelens/shared';
import { syncUser } from '@/lib/auth';
import { claimAuditsForUser } from '@/lib/claim-audits';
import { recordAuthEvent } from '@/lib/auth-events';
import { authLimit } from '@/lib/memory-rate-limit';
import { ApiError, handle, ipHashFor, parseBody } from '@/lib/request';
import { createServerSupabase } from '@/lib/supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/password — email + password sign-in (Supabase Auth verifies the bcrypt hash;
 * we never see or store passwords). Same generic error for unknown email and wrong password.
 */
export function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const input = await parseBody(req, PasswordLoginInputSchema);
    const limited = authLimit('password', ipHashFor(req), input.email);
    if (limited) throw new ApiError(429, 'RATE_LIMITED', limited);
    const supabase = await createServerSupabase();
    if (!supabase) throw new ApiError(503, 'AUTH_NOT_CONFIGURED', 'Sign-in is not available yet.');
    const { data, error } = await supabase.auth.signInWithPassword({
      email: input.email,
      password: input.password,
    });
    if (error || !data.user?.email) {
      const tooMany = /rate limit|too many/i.test(error?.message ?? '');
      const unconfirmed = /not confirmed/i.test(error?.message ?? '');
      if (!tooMany)
        await recordAuthEvent(req, { email: input.email, kind: 'failed', method: 'password' });
      throw new ApiError(
        tooMany ? 429 : 401,
        tooMany ? 'RATE_LIMITED' : unconfirmed ? 'EMAIL_NOT_CONFIRMED' : 'INVALID_CREDENTIALS',
        tooMany
          ? 'Too many attempts. Please wait a minute and try again.'
          : unconfirmed
            ? 'Please confirm your email first — check your inbox for the confirmation link.'
            : 'Incorrect email or password.',
      );
    }
    const synced = await syncUser(data.user.id, data.user.email, data.user.user_metadata, {
      emailConfirmed: Boolean(data.user.email_confirmed_at),
    });
    await claimAuditsForUser(synced.id);
    await recordAuthEvent(req, {
      email: data.user.email,
      kind: synced.created ? 'confirmed' : 'signin',
      method: 'password',
      userId: synced.id,
    });
    return NextResponse.json({
      ok: true,
      next: input.next ?? (isStaff(synced.role) ? '/admin' : '/dashboard'),
    });
  });
}
