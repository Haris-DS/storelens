import type Stripe from 'stripe';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { recordInvoice, stripe, upsertSubscriptionFromStripe } from '@/lib/stripe';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/stripe/webhook — the only place subscriptions become active or payments are
 * recorded. Verifies the Stripe signature on the raw body, processes each event once
 * (StripeEvent table) and is safe to retry.
 *
 * Subscribe in Stripe to: checkout.session.completed, customer.subscription.created,
 * customer.subscription.updated, customer.subscription.deleted, invoice.paid,
 * invoice.payment_failed, charge.refunded.
 */
export async function POST(req: Request): Promise<Response> {
  const s = stripe();
  const secret = env().STRIPE_WEBHOOK_SECRET;
  if (!s || !secret) return NextResponse.json({ error: 'not configured' }, { status: 503 });

  const sig = req.headers.get('stripe-signature');
  const body = await req.text();
  let event: Stripe.Event;
  try {
    if (!sig) throw new Error('missing signature');
    event = s.webhooks.constructEvent(body, sig, secret);
  } catch (e) {
    console.warn('[stripe] bad webhook signature', (e as Error).message);
    return NextResponse.json({ error: 'invalid signature' }, { status: 400 });
  }

  const prisma = db();
  // Claim the event first (unique id): two concurrent deliveries can't both be applied.
  try {
    await prisma.stripeEvent.create({ data: { id: event.id, type: event.type } });
  } catch {
    return NextResponse.json({ received: true, duplicate: true });
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object;
        if (session.subscription) {
          const sub = await s.subscriptions.retrieve(
            typeof session.subscription === 'string'
              ? session.subscription
              : session.subscription.id,
          );
          if (!sub.metadata?.userId && session.client_reference_id)
            sub.metadata = { ...sub.metadata, userId: session.client_reference_id };
          await upsertSubscriptionFromStripe(sub);
        }
        break;
      }
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted': {
        // Apply Stripe's *current* state, not the event payload: a late retry of an older
        // "updated (active)" event must not reactivate a subscription cancelled since.
        const current = await s.subscriptions.retrieve(event.data.object.id);
        await upsertSubscriptionFromStripe(current);
        break;
      }
      case 'invoice.paid':
        await recordInvoice(event.data.object, 'succeeded');
        break;
      case 'invoice.payment_failed':
        await recordInvoice(event.data.object, 'failed');
        break;
      case 'charge.refunded': {
        const charge = event.data.object;
        const pi =
          typeof charge.payment_intent === 'string'
            ? charge.payment_intent
            : charge.payment_intent?.id;
        if (pi && charge.refunded)
          await prisma.payment.updateMany({
            where: { stripePaymentIntentId: pi },
            data: { status: 'refunded' },
          });
        break;
      }
      default:
        break;
    }
  } catch (e) {
    console.error('[stripe] webhook handler failed', event.type, e);
    // Release the claim so Stripe's retry is processed, then ask Stripe to retry (500).
    await prisma.stripeEvent.delete({ where: { id: event.id } }).catch(() => undefined);
    return NextResponse.json({ error: 'handler failed' }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
