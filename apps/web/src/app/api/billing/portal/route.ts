import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { apiError, handle } from '@/lib/request';
import { stripe } from '@/lib/stripe';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/billing/portal — Stripe customer portal (cards, invoices, cancel, switch plan). */
export function POST(): Promise<Response> {
  return handle(async () => {
    const s = stripe();
    if (!s) return apiError(409, 'PAYMENTS_DISABLED', 'Online payments are not available yet.');
    const user = await currentUser();
    if (!user) return apiError(401, 'SIGN_IN_REQUIRED', 'Sign in first.');
    const row = await db().user.findUnique({
      where: { id: user.id },
      select: { stripeCustomerId: true },
    });
    if (!row?.stripeCustomerId)
      return apiError(404, 'NO_BILLING_ACCOUNT', 'You have no card payments yet.');
    const portal = await s.billingPortal.sessions.create({
      customer: row.stripeCustomerId,
      return_url: `${env().NEXT_PUBLIC_APP_URL}/account`,
    });
    return NextResponse.json({ url: portal.url });
  });
}
