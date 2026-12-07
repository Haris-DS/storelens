import { NextResponse } from 'next/server';
import { CreateAuditInputSchema, isStaff } from '@storelens/shared';
import { createAudit } from '@/lib/audits';
import { currentUser } from '@/lib/auth';
import { ApiError, clientIp, handle, ipHashFor, parseBody } from '@/lib/request';
import { verifyTurnstile, weakBotProtection } from '@/lib/turnstile';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/audits — start an audit without signup (PRD §6). */
export function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const input = await parseBody(req, CreateAuditInputSchema);
    const user = await currentUser();

    // Signed-in users are accountable by account (and rate-limited per account); anonymous
    // requests must pass Turnstile before anything is enqueued or crawled.
    if (!user) {
      const captcha = await verifyTurnstile(input.turnstileToken, clientIp(req));
      if (!captcha.ok) {
        // A missing captcha secret is our fault, not the visitor's: say so instead of asking
        // them to retry a verification that can never succeed.
        if (captcha.reason === 'captcha_not_configured')
          throw new ApiError(
            503,
            'AUDITS_UNAVAILABLE',
            'Anonymous audits are temporarily unavailable. Please sign in or try again later.',
            captcha.reason,
          );
        throw new ApiError(
          400,
          'CAPTCHA_FAILED',
          'Please complete the verification and try again.',
          captcha.reason,
        );
      }
    }

    const result = await createAudit({
      url: input.url,
      ipHash: ipHashFor(req),
      userId: user?.id ?? null,
      isAdmin: isStaff(user?.role),
      weakBotProtection: !user && weakBotProtection(),
      notifyEmail: input.notifyEmail,
      force: input.force,
      targetMarket: input.targetMarket,
      additionalMarkets: input.additionalMarkets,
      marketShares: input.marketShares,
    });
    return NextResponse.json(result, { status: result.cached ? 200 : 201 });
  });
}
