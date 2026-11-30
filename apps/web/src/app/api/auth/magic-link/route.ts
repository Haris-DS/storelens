import { NextResponse } from 'next/server';
import { MagicLinkInputSchema } from '@storelens/shared';
import { env } from '@/lib/env';
import { authLimit } from '@/lib/memory-rate-limit';
import { ApiError, handle, ipHashFor, parseBody } from '@/lib/request';
import { createServerSupabase } from '@/lib/supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/magic-link — email gate (PRD §6). Supabase sends the link; the account is
 * created implicitly on first click (ADR-001). `next` must be a relative path.
 */
export function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const input = await parseBody(req, MagicLinkInputSchema);
    const limited = authLimit('magic-link', ipHashFor(req), input.email);
    if (limited) throw new ApiError(429, 'RATE_LIMITED', limited);
    const supabase = await createServerSupabase();
    if (!supabase)
      throw new ApiError(
        503,
        'AUTH_NOT_CONFIGURED',
        'Sign-in is not available yet. Please try again later.',
      );

    const callback = new URL('/auth/callback', env().NEXT_PUBLIC_APP_URL);
    if (input.next) callback.searchParams.set('next', input.next);

    const { error } = await supabase.auth.signInWithOtp({
      email: input.email,
      options: { emailRedirectTo: callback.toString(), shouldCreateUser: true },
    });
    if (error) {
      const tooMany = /rate limit|too many/i.test(error.message);
      throw new ApiError(
        tooMany ? 429 : 400,
        tooMany ? 'RATE_LIMITED' : 'MAGIC_LINK_FAILED',
        tooMany
          ? 'Too many sign-in emails. Please wait a minute and try again.'
          : 'Could not send the sign-in link. Check the address and try again.',
      );
    }
    return NextResponse.json({ ok: true });
  });
}
