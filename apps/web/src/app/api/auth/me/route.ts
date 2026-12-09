import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/auth/me — the signed-in user for client-side UI (header account menu), or null.
 * Never cached: static pages are prerendered without a session, so the header asks at runtime.
 * `role` is the server's effective role; `name` and `username` are for display only. `email` is
 * for the sign-in card; the header menu drops it (`menuAccount`) and never shows the address.
 */
export async function GET(): Promise<Response> {
  const user = await currentUser().catch(() => null);
  return NextResponse.json(
    {
      user: user
        ? {
            email: user.email,
            role: user.role,
            name: user.name ?? null,
            username: user.username ?? null,
          }
        : null,
    },
    { headers: { 'cache-control': 'private, no-store' } },
  );
}
