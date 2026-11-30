/**
 * Creates (or repairs) the platform owner account (role: superadmin).
 *
 *   ADMIN_BOOTSTRAP_EMAIL=you@example.com \
 *   ADMIN_INITIAL_PASSWORD='…' \
 *   pnpm --filter @storelens/scripts create-admin [--reset-password]
 *
 * - The email and password come only from the environment (or a secret manager that injects
 *   them). Nothing is hard-coded or written to disk, and the password is never printed.
 * - Supabase Auth stores the password hashed (bcrypt); StoreLens never sees or stores it.
 * - Idempotent: an existing auth user keeps their password unless --reset-password is passed.
 * - The app-side User row is upserted with role=admin and status=active.
 *
 * Also add the same email to ADMIN_EMAILS in the web deployment so the role is re-asserted on
 * every sign-in.
 */
import { prisma, requireEnv } from './lib';

interface AuthUser {
  id: string;
  email?: string;
}

async function main() {
  const email = requireEnv('ADMIN_BOOTSTRAP_EMAIL').trim().toLowerCase();
  const password = requireEnv('ADMIN_INITIAL_PASSWORD');
  const supabaseUrl = requireEnv('NEXT_PUBLIC_SUPABASE_URL').replace(/\/$/, '');
  const serviceKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
  const resetPassword = process.argv.includes('--reset-password');

  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
    throw new Error('ADMIN_BOOTSTRAP_EMAIL is not a valid email');
  if (password.length < 12)
    throw new Error('ADMIN_INITIAL_PASSWORD must be at least 12 characters');

  const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Content-Type': 'application/json',
  };
  const api = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const res = await fetch(`${supabaseUrl}/auth/v1${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    if (!res.ok)
      throw new Error(`Supabase ${method} ${path} failed (${res.status}): ${text.slice(0, 300)}`);
    return (text ? JSON.parse(text) : {}) as T;
  };

  // Find an existing auth user by email (paged admin listing).
  let authUser: AuthUser | undefined;
  for (let page = 1; page <= 50 && !authUser; page++) {
    const { users } = await api<{ users: AuthUser[] }>(
      'GET',
      `/admin/users?page=${page}&per_page=200`,
    );
    authUser = users.find((u) => u.email?.toLowerCase() === email);
    if (users.length < 200) break;
  }

  if (!authUser) {
    authUser = await api<AuthUser>('POST', '/admin/users', {
      email,
      password,
      email_confirm: true,
    });
    console.log(`Created auth user for ${email}`);
  } else if (resetPassword) {
    await api('PUT', `/admin/users/${authUser.id}`, { password, email_confirm: true });
    console.log(`Reset password for existing auth user ${email}`);
  } else {
    console.log(
      `Auth user ${email} already exists — password unchanged (pass --reset-password to set it)`,
    );
  }

  const db = prisma();
  try {
    const existing = await db.user.findUnique({ where: { id: authUser.id } });
    if (existing) {
      await db.user.update({
        where: { id: authUser.id },
        data: { role: 'superadmin', status: 'active', email },
      });
    } else {
      await db.user.create({
        data: {
          id: authUser.id,
          email,
          role: 'superadmin',
          ownedOrganizations: { create: { name: 'StoreLens admin' } },
        },
      });
    }
    console.log(`User ${email} is an active super admin (platform owner).`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
