import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

// Synthetic data only: no Supabase or database is reached.
const state = vi.hoisted(() => ({
  authUser: null as null | Record<string, unknown>,
  row: null as null | Record<string, unknown>,
  updates: [] as unknown[],
}));

vi.mock('@/lib/supabase', () => ({
  createServerSupabase: async () => ({
    auth: { getUser: async () => ({ data: { user: state.authUser } }) },
  }),
}));
vi.mock('@/lib/db', () => ({
  db: () => ({
    user: {
      findUnique: async () => state.row,
      create: async () => {
        throw new Error('not expected: the account exists');
      },
      update: async (args: unknown) => {
        state.updates.push(args);
        return state.row;
      },
    },
  }),
}));
vi.mock('@/lib/billing', () => ({
  getSignupSetting: async () => ({ requireApproval: false }),
  startSignupTrial: async () => undefined,
}));
vi.mock('@/lib/env', () => ({ bootstrapRole: () => null }));

const { currentUser } = await import('@/lib/auth');
const { GET } = await import('@/app/api/auth/me/route');

function signIn(meta: Record<string, unknown>, row: Record<string, unknown>) {
  state.authUser = {
    id: 'u-1',
    email: 'qa.persona@example.com',
    email_confirmed_at: '2026-12-01T00:00:00Z',
    user_metadata: meta,
  };
  state.row = {
    id: 'u-1',
    email: 'qa.persona@example.com',
    name: null,
    firstName: null,
    lastName: null,
    phone: null,
    storeUrl: null,
    role: 'user',
    status: 'active',
    ...row,
  };
}

beforeEach(() => {
  state.authUser = null;
  state.row = null;
  state.updates = [];
});

describe('currentUser identity fields', () => {
  it('takes the name from our profile and the username from provider metadata', async () => {
    signIn({ user_name: 'jordanlee' }, { firstName: 'Jordan', lastName: 'Lee', role: 'admin' });
    await expect(currentUser()).resolves.toMatchObject({
      role: 'admin',
      name: 'Jordan Lee',
      username: 'jordanlee',
    });
  });

  it('never takes a role from user metadata', async () => {
    signIn({ role: 'superadmin', app_role: 'superadmin', user_name: 'sneaky' }, { role: 'user' });
    const user = await currentUser();
    expect(user?.role).toBe('user');
    expect(state.updates).toEqual([]);
  });

  it('a suspended admin is a customer for display too (effective role)', async () => {
    signIn({}, { role: 'admin', status: 'suspended', name: 'Staff Person' });
    await expect(currentUser()).resolves.toMatchObject({ role: 'user', name: 'Staff Person' });
  });

  it('missing names stay null, never empty or "undefined"', async () => {
    signIn({}, { firstName: '', lastName: null, name: 'undefined' });
    await expect(currentUser()).resolves.toMatchObject({ name: null, username: null });
  });
});

describe('GET /api/auth/me', () => {
  it('returns null when signed out', async () => {
    const res = await GET();
    expect(await res.json()).toEqual({ user: null });
    expect(res.headers.get('cache-control')).toBe('private, no-store');
  });

  it('returns email, effective role and display fields only', async () => {
    signIn(
      { user_name: 'jordanlee', role: 'superadmin' },
      {
        firstName: 'Jordan',
        lastName: 'Lee',
        role: 'superadmin',
        phone: '+15555550100',
        stripeCustomerId: 'cus_test',
      },
    );
    expect(await (await GET()).json()).toEqual({
      user: {
        email: 'qa.persona@example.com',
        role: 'superadmin',
        name: 'Jordan Lee',
        username: 'jordanlee',
      },
    });
  });
});
