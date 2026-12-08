import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { sessionCookieOptions } from './lib/session-cookies';

/**
 * Refreshes the Supabase session cookie on every request (ADR-001). Server Components cannot
 * write cookies, so the proxy is where expired access tokens get renewed.
 */
const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * CSRF defence in depth (session cookies are already SameSite=Lax): a state-changing API call
 * that carries an Origin header must come from this site. Server-to-server webhooks send no
 * Origin and are excluded from the proxy entirely.
 */
function crossSiteWrite(request: NextRequest): boolean {
  if (!UNSAFE.has(request.method) || !request.nextUrl.pathname.startsWith('/api/')) return false;
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    return new URL(origin).host !== request.headers.get('host');
  } catch {
    return true;
  }
}

export async function proxy(request: NextRequest) {
  if (crossSiteWrite(request))
    return NextResponse.json(
      { error: { code: 'CROSS_SITE', message: 'Cross-site request refused.' } },
      { status: 403 },
    );
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return NextResponse.next();

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookieOptions: sessionCookieOptions(),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(toSet) {
        for (const { name, value } of toSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of toSet) response.cookies.set(name, value, options);
      },
    },
  });
  // Touching getUser() triggers a refresh when the access token has expired.
  await supabase.auth.getUser();
  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|api/stripe/webhook|api/shopify/pixels|api/shopify/webhooks|favicon.ico|site.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
