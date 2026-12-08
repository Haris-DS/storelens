import type { CookieOptionsWithName } from '@supabase/ssr';

/**
 * Supabase session cookies. Sessions are only ever read on the server (there is no browser
 * Supabase client), so page scripts never need them: httpOnly keeps an injected script from
 * stealing a session. Secure whenever the app is served over https.
 */
export function sessionCookieOptions(
  appUrl: string | undefined = process.env.NEXT_PUBLIC_APP_URL,
): CookieOptionsWithName {
  return {
    path: '/',
    sameSite: 'lax',
    httpOnly: true,
    secure: (appUrl ?? '').startsWith('https://'),
  };
}
