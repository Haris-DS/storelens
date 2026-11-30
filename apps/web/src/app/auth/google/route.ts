import { isSafeRedirectPath } from '@storelens/shared';
import { NextResponse, type NextRequest } from 'next/server';
import { env } from '@/lib/env';
import { createServerSupabase } from '@/lib/supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /auth/google?next=/path — start Google OAuth via Supabase (ADR-001). */
export async function GET(req: NextRequest): Promise<Response> {
  const appUrl = env().NEXT_PUBLIC_APP_URL;
  const next = new URL(req.url).searchParams.get('next');
  const supabase = await createServerSupabase();
  if (!supabase) return NextResponse.redirect(new URL('/login?error=not_configured', appUrl));
  const callback = new URL('/auth/callback', appUrl);
  if (isSafeRedirectPath(next)) callback.searchParams.set('next', next);
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: callback.toString() },
  });
  if (error || !data.url)
    return NextResponse.redirect(new URL('/login?error=oauth_failed', appUrl));
  return NextResponse.redirect(data.url);
}
