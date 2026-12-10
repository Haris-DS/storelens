import 'server-only';
import { cache } from 'react';
import {
  effectiveRole,
  isStaff,
  normalizeStoreUrl,
  type UserRole,
  type UserStatus,
} from '@storelens/shared';
import { getSignupSetting, startSignupTrial } from './billing';
import { db } from './db';
import { bootstrapRole } from './env';
import { profileName, usernameFromMetadata } from './identity';
import { createServerSupabase } from './supabase';

/** Authenticated user as seen by route handlers and server components. */
export interface CurrentUser {
  id: string;
  email: string;
  /** Effective role: staff powers apply only while the account is active (see effectiveRole). */
  role: UserRole;
  /**
   * Only `active` accounts use the app. Pending (awaiting approval), rejected and suspended
   * accounts can sign in to see why, but cannot run audits or manage stores.
   */
  status: UserStatus;
  /** True when this call created the account (first confirmed sign-in). */
  created?: boolean;
  /** Display only: the person's name from our profile (first + last name, else full name). */
  name?: string | null;
  /**
   * Display only: a username from the sign-in provider's metadata, when it set one. Metadata is
   * user-editable, so this never decides access.
   */
  username?: string | null;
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
  const synced = await syncUser(user.id, user.email, user.user_metadata, {
    emailConfirmed: Boolean(user.email_confirmed_at),
  });
  return { ...synced, username: usernameFromMetadata(user.user_metadata) };
});

/** Profile fields saved in Supabase user metadata at sign-up. */
export function profileFromMetadata(meta: unknown): {
  name: string | null;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  storeUrl: string | null;
} {
  const m = (meta && typeof meta === 'object' ? meta : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 300) : null);
  const firstName = str(m.first_name);
  const lastName = str(m.last_name);
  return {
    name:
      str(m.full_name) ?? str(m.name) ?? ([firstName, lastName].filter(Boolean).join(' ') || null),
    firstName,
    lastName,
    phone: str(m.phone),
    // Metadata is user-editable through Supabase: keep only a valid public store URL.
    storeUrl: (() => {
      const v = str(m.store_url);
      if (!v) return null;
      try {
        return normalizeStoreUrl(v).url;
      } catch {
        return null;
      }
    })(),
  };
}

/**
 * `emailConfirmed`: Supabase has confirmed the address (email_confirmed_at). Staff roles from
 * ADMIN_EMAILS / SUPER_ADMIN_EMAILS are granted only to confirmed addresses, so nobody can
 * become staff by signing up with a listed address they cannot receive mail at.
 */
export async function syncUser(
  id: string,
  email: string,
  meta: unknown,
  opts: { emailConfirmed: boolean },
): Promise<CurrentUser> {
  const prisma = db();
  const lower = email.toLowerCase();
  const envRole = opts.emailConfirmed ? bootstrapRole(lower) : null;
  const shouldBeAdmin = envRole !== null;
  const profile = profileFromMetadata(meta);
  const existing = await prisma.user.findUnique({ where: { id } });
  // With sign-up approval on, new customer accounts wait for an admin (admins never wait).
  const needsApproval =
    !existing && !shouldBeAdmin
      ? await getSignupSetting()
          .then((s) => s.requireApproval)
          .catch(() => true)
      : false;
  const user =
    existing ??
    (await prisma.user.create({
      data: {
        id,
        email: lower,
        ...profile,
        role: envRole ?? 'user',
        status: needsApproval ? 'pending' : 'active',
        ownedOrganizations: {
          create: {
            name: profile.name ? `${profile.name}’s workspace` : 'Personal workspace',
          },
        },
      },
    }));
  // New customer accounts start the configured trial (admins need no plan). Accounts waiting
  // for approval start it when approved, so the wait does not use up trial days.
  if (!existing && !shouldBeAdmin && !needsApproval)
    await startSignupTrial(id).catch(() => undefined);

  // Keep the mirror current: role bootstrap, email changes, and profile fields that were
  // missing (e.g. accounts created before sign-up collected them).
  const patch: Record<string, string> = {};
  if (existing) {
    // Admins appointed by env never wait for approval.
    if (shouldBeAdmin && existing.status === 'pending') patch.status = 'active';
    // Env-granted roles only ever promote (super admin > admin > user), never demote.
    const rank = { user: 0, admin: 1, superadmin: 2 } as const;
    if (envRole && rank[envRole] > rank[existing.role]) patch.role = envRole;
    if (existing.email !== lower) patch.email = lower;
    const storedRole = (patch.role as UserRole | undefined) ?? existing.role;
    for (const k of ['name', 'firstName', 'lastName', 'phone', 'storeUrl'] as const) {
      // Staff own no store and may clear their store URL on the account page, so our database
      // is the only source for it: auth metadata that is stale (its update failed) or edited
      // by the user never refills it. Checked on the stored role, so suspension changes nothing.
      if (k === 'storeUrl' && isStaff(storedRole)) continue;
      const v = profile[k];
      if (v && !existing[k]) patch[k] = v;
    }
    if (Object.keys(patch).length) await prisma.user.update({ where: { id }, data: patch });
  }
  const role = (patch.role as UserRole | undefined) ?? user.role;
  const status = (patch.status as UserStatus | undefined) ?? user.status;
  return {
    id: user.id,
    email: lower,
    role: effectiveRole(role, status),
    status,
    created: !existing,
    name: profileName({ ...user, ...patch }),
  };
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
