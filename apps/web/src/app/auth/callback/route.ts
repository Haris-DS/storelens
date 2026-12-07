import { safeRedirectPath } from '@storelens/shared';
import { NextResponse, type NextRequest } from 'next/server';
import { syncUser } from '@/lib/auth';
import { recordAuthEvent } from '@/lib/auth-events';
import { claimAuditsForUser } from '@/lib/claim-audits';
import { env } from '@/lib/env';
import { createServerSupabase } from '@/lib/supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function safeNext(raw: string | null): string {
  return safeRedirectPath(raw, '/dashboard');
}

/**
 * GET /auth/callback — completes magic-link (PKCE `code` or `token_hash`) and OAuth sign-in,
 * mirrors the user, claims anonymous audits from this browser, then redirects to `next`.
 */
export async function GET(req: NextRequest): Promise<Response> {
  const url = new URL(req.url);
  const next = safeNext(url.searchParams.get('next'));
  const appUrl = env().NEXT_PUBLIC_APP_URL;
  const supabase = await createServerSupabase();
  if (!supabase) return NextResponse.redirect(new URL('/login?error=not_configured', appUrl));

  const code = url.searchParams.get('code');
  const tokenHash = url.searchParams.get('token_hash');
  const type = url.searchParams.get('type');

  let error: string | null;
  if (code) {
    const res = await supabase.auth.exchangeCodeForSession(code);
    error = res.error?.message ?? null;
  } else if (
    tokenHash &&
    (type === 'magiclink' || type === 'email' || type === 'signup' || type === 'recovery')
  ) {
    // `recovery` = password-reset link: signs the user in, then `next` is /account/password.
    const res = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: type === 'signup' ? 'signup' : type === 'recovery' ? 'recovery' : 'email',
    });
    error = res.error?.message ?? null;
  } else {
    error = 'missing_code';
  }
  if (error) {
    console.warn('[auth] callback failed', error);
    return NextResponse.redirect(
      new URL(`/login?error=link_invalid&next=${encodeURIComponent(next)}`, appUrl),
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user?.email) {
    const synced = await syncUser(user.id, user.email, user.user_metadata, {
      emailConfirmed: Boolean(user.email_confirmed_at),
    });
    await claimAuditsForUser(synced.id);
    const provider = (user.app_metadata as { provider?: unknown } | undefined)?.provider;
    await recordAuthEvent(req, {
      email: user.email,
      // The sign-up confirmation link, or a first sign-in that created the account.
      kind: type === 'signup' || synced.created ? 'confirmed' : 'signin',
      method: provider === 'google' ? 'google' : 'email_link',
      userId: synced.id,
    });
  }
  return NextResponse.redirect(new URL(next, appUrl));
}
