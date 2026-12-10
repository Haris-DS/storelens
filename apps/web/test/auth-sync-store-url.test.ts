import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

type Row = {
  id: string;
  email: string;
  role: 'user' | 'admin' | 'superadmin';
  status: string;
  name: string | null;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  storeUrl: string | null;
};

const deps = vi.hoisted(() => ({
  row: null as Row | null,
  envRoles: new Map<string, 'admin' | 'superadmin'>(),
  update: vi.fn(async () => ({})),
  create: vi.fn(async () => ({})),
}));

vi.mock('@/lib/db', () => ({
  db: () => ({
    user: { findUnique: async () => deps.row, update: deps.update, create: deps.create },
  }),
}));
vi.mock('@/lib/env', () => ({ bootstrapRole: (e: string) => deps.envRoles.get(e) ?? null }));
vi.mock('@/lib/billing', () => ({
  getSignupSetting: async () => ({ requireApproval: false }),
  startSignupTrial: async () => undefined,
}));
vi.mock('@/lib/supabase', () => ({ createServerSupabase: async () => null }));

const { syncUser } = await import('@/lib/auth');

const confirmed = { emailConfirmed: true };
/** Auth metadata still holding the store URL saved at sign-up. */
const staleMeta = {
  first_name: 'Sam',
  last_name: 'Rivera',
  phone: '+1 555 010 0199',
  store_url: 'old-store.example.com',
};

const existing = (over: Partial<Row>): Row => ({
  id: 'u-1',
  email: 'sam@example.com',
  role: 'user',
  status: 'active',
  name: 'Sam Rivera',
  firstName: 'Sam',
  lastName: 'Rivera',
  phone: '+1 555 010 0199',
  storeUrl: null,
  ...over,
});

const patched = () =>
  (deps.update.mock.calls as unknown as Array<[{ data: Record<string, unknown> }]>).map(
    ([arg]) => arg.data,
  );

beforeEach(() => {
  deps.row = null;
  deps.envRoles.clear();
  deps.update.mockClear();
  deps.create.mockClear();
});

describe('syncUser keeps a cleared staff store URL cleared', () => {
  it.each(['superadmin', 'admin'] as const)(
    'does not refill a %s store URL from stale auth metadata (failed metadata update)',
    async (role) => {
      // The database update cleared the store URL; the auth-metadata update did not happen.
      deps.row = existing({ role, storeUrl: null });
      await syncUser('u-1', 'sam@example.com', staleMeta, confirmed);
      expect(patched().some((d) => 'storeUrl' in d)).toBe(false);
    },
  );

  it('does not refill it for a suspended super admin either (stored role)', async () => {
    deps.row = existing({ role: 'superadmin', status: 'suspended', storeUrl: null });
    const user = await syncUser('u-1', 'sam@example.com', staleMeta, confirmed);
    expect(user.role).toBe('user'); // effective role while suspended
    expect(patched().some((d) => 'storeUrl' in d)).toBe(false);
  });

  it('does not refill it on the request that promotes an account to staff', async () => {
    deps.envRoles.set('sam@example.com', 'admin');
    deps.row = existing({ role: 'user', storeUrl: null });
    await syncUser('u-1', 'sam@example.com', staleMeta, confirmed);
    expect(patched()).toEqual([{ role: 'admin' }]);
  });

  it('still fills other missing staff fields from metadata', async () => {
    deps.row = existing({ role: 'superadmin', phone: null, storeUrl: null });
    await syncUser('u-1', 'sam@example.com', staleMeta, confirmed);
    expect(patched()).toEqual([{ phone: '+1 555 010 0199' }]);
  });
});

describe('syncUser for customers (unchanged)', () => {
  it('fills a missing customer store URL from metadata, normalized', async () => {
    deps.row = existing({ role: 'user', storeUrl: null });
    await syncUser('u-1', 'sam@example.com', staleMeta, confirmed);
    expect(patched()).toEqual([{ storeUrl: 'https://old-store.example.com' }]);
  });

  it('never overwrites a store URL the database already has', async () => {
    deps.row = existing({ role: 'user', storeUrl: 'https://current.example.com' });
    await syncUser('u-1', 'sam@example.com', staleMeta, confirmed);
    expect(deps.update).not.toHaveBeenCalled();
  });

  it('creates a new account with the store URL from sign-up', async () => {
    deps.row = null;
    await syncUser('u-1', 'sam@example.com', staleMeta, confirmed);
    expect(deps.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ storeUrl: 'https://old-store.example.com', role: 'user' }),
    });
  });
});
