import 'server-only';
import { cache } from 'react';
import type { UserRole, UserStatus } from '@storelens/shared';
import { startSignupTrial } from './billing';
import { db } from './db';
import { adminEmails } from './env';
import { createServerSupabase } from './supabase';

/** Authenticated user as seen by route handlers and server components. */
export interface CurrentUser {
  id: string;
  email: string;
  role: UserRole;
  /** Suspended accounts can sign in (to see why) but cannot run audits or manage stores. */
  status: UserStatus;
}

/**
 * Resolve the signed-in user from the Supabase session and mirror it into our `User` table
 * (lazily, on first authenticated request — ADR-001). Admins are bootstrapped from
 * ADMIN_EMAILS. Memoized per request with React cache().
 */
export const currentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createServerSupabase();
  if (!supabase) return null;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return null;
  return syncUser(
    user.id,
    user.email,
    (user.user_metadata as { full_name?: string; name?: string } | null)?.full_name ?? null,
  );
});

export async function syncUser(
  id: string,
  email: string,
  name: string | null,
): Promise<CurrentUser> {
  const prisma = db();
  const lower = email.toLowerCase();
  const shouldBeAdmin = adminEmails().has(lower);
  const existing = await prisma.user.findUnique({ where: { id } });
  const user =
    existing ??
    (await prisma.user.create({
      data: {
        id,
        email: lower,
        name,
        role: shouldBeAdmin ? 'admin' : 'user',
        ownedOrganizations: {
          create: { name: name ? `${name}’s workspace` : 'Personal workspace' },
        },
      },
    }));
  // New customer accounts start the configured trial (admins need no plan).
  if (!existing && !shouldBeAdmin) await startSignupTrial(id).catch(() => undefined);
  if (existing && shouldBeAdmin && existing.role !== 'admin') {
    await prisma.user.update({ where: { id }, data: { role: 'admin' } });
    return { id, email: lower, role: 'admin', status: existing.status };
  }
  if (existing && existing.email !== lower) {
    await prisma.user.update({ where: { id }, data: { email: lower } });
  }
  return { id: user.id, email: lower, role: user.role, status: user.status };
}

export async function requireUser(): Promise<CurrentUser> {
  const user = await currentUser();
  if (!user) throw new AuthRequiredError();
  return user;
}

export class AuthRequiredError extends Error {
  constructor() {
    super('Authentication required');
  }
}
