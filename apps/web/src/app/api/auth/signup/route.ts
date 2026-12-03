import { NextResponse } from 'next/server';
import { InvalidStoreUrlError, normalizeStoreUrl, SignupInputSchema } from '@storelens/shared';
import { env } from '@/lib/env';
import { recordAuthEvent } from '@/lib/auth-events';
import { authLimit } from '@/lib/memory-rate-limit';
import { ApiError, handle, ipHashFor, parseBody } from '@/lib/request';
import { createServerSupabase } from '@/lib/supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/signup — create an email + password account with the customer's profile
 * (first/last name, phone, store URL) stored as Supabase user metadata. Supabase emails a
 * confirmation link; the account (profile + trial) is mirrored into our database when the
 * link is opened (/auth/callback). The response never reveals whether the email already had
 * an account.
 */
export function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const input = await parseBody(req, SignupInputSchema);
    const limited = authLimit('signup', ipHashFor(req), input.email);
    if (limited) throw new ApiError(429, 'RATE_LIMITED', limited);
    const supabase = await createServerSupabase();
    if (!supabase) throw new ApiError(503, 'AUTH_NOT_CONFIGURED', 'Sign-up is not available yet.');
    let storeUrl: string;
    try {
      storeUrl = normalizeStoreUrl(input.storeUrl).url;
    } catch (e) {
      if (e instanceof InvalidStoreUrlError)
        throw new ApiError(400, 'INVALID_STORE_URL', e.message);
      throw e;
    }
    const callback = new URL('/auth/callback', env().NEXT_PUBLIC_APP_URL);
    callback.searchParams.set('next', input.next ?? '/dashboard');
    const { data, error } = await supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        emailRedirectTo: callback.toString(),
        data: {
          first_name: input.firstName,
          last_name: input.lastName,
          full_name: `${input.firstName} ${input.lastName}`,
          phone: input.phone,
          store_url: storeUrl,
        },
      },
    });
    if (error && /rate limit|too many/i.test(error.message))
      throw new ApiError(
        429,
        'RATE_LIMITED',
        'Too many attempts. Please wait a minute and try again.',
      );
    if (error && /password/i.test(error.message))
      throw new ApiError(400, 'WEAK_PASSWORD', error.message);
    if (!error)
      await recordAuthEvent(req, {
        email: input.email,
        kind: 'signup',
        method: 'password',
        userId: data.user?.id,
      });
    return NextResponse.json({ ok: true });
  });
}
