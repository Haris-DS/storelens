import 'server-only';
import { db } from './db';
import { ipHashFor } from './request';

export type AuthEventKind = 'signup' | 'confirmed' | 'signin' | 'failed';
export type AuthMethod = 'password' | 'email_link' | 'google';

/** Record sign-up / sign-in activity for the admin page. Never fails the caller. */
export async function recordAuthEvent(
  req: Request,
  e: { email: string; kind: AuthEventKind; method?: AuthMethod; userId?: string | null },
): Promise<void> {
  try {
    const prisma = db();
    // Link to our user row only if it exists (sign-ups are recorded before confirmation).
    const userId = e.userId
      ? ((await prisma.user.findUnique({ where: { id: e.userId }, select: { id: true } }))?.id ??
        null)
      : null;
    await prisma.authEvent.create({
      data: {
        email: e.email.toLowerCase().slice(0, 320),
        kind: e.kind,
        method: e.method ?? null,
        userId,
        ipHash: ipHashFor(req),
        userAgent: req.headers.get('user-agent')?.slice(0, 200) ?? null,
      },
    });
  } catch (error) {
    console.error('[auth] could not record auth event', error);
  }
}
