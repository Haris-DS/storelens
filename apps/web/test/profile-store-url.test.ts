import { effectiveRole } from '@storelens/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), flush: vi.fn(async () => true) }));

type Role = 'user' | 'admin' | 'superadmin';
const deps = vi.hoisted(() => ({
  user: null as null | { id: string; email: string; role: Role; status: string },
  update: vi.fn(async () => ({})),
  updateUser: vi.fn(async () => ({ data: {}, error: null })),
}));

vi.mock('@/lib/auth', () => ({ currentUser: async () => deps.user }));
vi.mock('@/lib/db', () => ({ db: () => ({ user: { update: deps.update } }) }));
vi.mock('@/lib/supabase', () => ({
  createServerSupabase: async () => ({ auth: { updateUser: deps.updateUser } }),
}));

const { decideProfileStoreUrl } = await import('@/lib/profile');
const { PUT } = await import('@/app/api/account/profile/route');

const body = {
  firstName: 'Sam',
  lastName: 'Rivera',
  phone: '+1 555 010 0199',
  storeUrl: '',
};

function save(input: Record<string, unknown>) {
  return PUT(
    new Request('http://localhost:3000/api/account/profile', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    }),
  );
}

const signIn = (role: Role, status = 'active') => {
  deps.user = { id: `u-${role}`, email: `${role}@example.com`, role, status };
};

beforeEach(() => {
  deps.user = null;
  deps.update.mockClear();
  deps.updateUser.mockClear();
});

describe('decideProfileStoreUrl', () => {
  it.each(['admin', 'superadmin'])('lets %s save without a store URL', (role) => {
    expect(decideProfileStoreUrl(undefined, role)).toEqual({ ok: true, storeUrl: null });
  });

  it('still requires a store URL from customers', () => {
    expect(decideProfileStoreUrl(undefined, 'user')).toEqual({
      ok: false,
      code: 'STORE_URL_REQUIRED',
      message: 'Enter your store URL',
    });
  });

  it('treats a suspended staff member as a customer (effective role)', () => {
    const role = effectiveRole('superadmin', 'suspended');
    expect(decideProfileStoreUrl(undefined, role).ok).toBe(false);
  });

  it.each(['user', 'admin', 'superadmin'])('normalizes a store URL given by %s', (role) => {
    expect(decideProfileStoreUrl('Shop.Example.com/products/x?utm=1', role)).toEqual({
      ok: true,
      storeUrl: 'https://shop.example.com',
    });
  });

  it.each(['user', 'superadmin'])('rejects an unusable store URL from %s', (role) => {
    expect(decideProfileStoreUrl('127.0.0.1', role)).toMatchObject({
      ok: false,
      code: 'INVALID_STORE_URL',
    });
  });
});

describe('PUT /api/account/profile', () => {
  it('requires sign-in', async () => {
    const res = await save(body);
    expect(res.status).toBe(401);
    expect(deps.update).not.toHaveBeenCalled();
  });

  it.each(['superadmin', 'admin'] as const)(
    'saves a %s profile with an empty store URL and clears it everywhere',
    async (role) => {
      signIn(role);
      const res = await save(body);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true, storeUrl: null });
      expect(deps.update).toHaveBeenCalledWith({
        where: { id: `u-${role}` },
        data: {
          firstName: 'Sam',
          lastName: 'Rivera',
          name: 'Sam Rivera',
          phone: '+1 555 010 0199',
          storeUrl: null,
        },
      });
      // Cleared in the auth profile too, so the sign-in sync cannot copy the old one back.
      expect(deps.updateUser).toHaveBeenCalledWith({
        data: expect.objectContaining({ store_url: null }),
      });
    },
  );

  it('keeps the database change when the auth-metadata update returns an error', async () => {
    signIn('superadmin');
    deps.updateUser.mockResolvedValueOnce({ data: {}, error: { message: 'unavailable' } } as never);
    const res = await save(body);
    expect(res.status).toBe(200);
    expect(deps.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ storeUrl: null }) }),
    );
  });

  it('keeps the database change when the auth-metadata update throws', async () => {
    signIn('admin');
    deps.updateUser.mockRejectedValueOnce(new Error('network down'));
    const res = await save(body);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, storeUrl: null });
    expect(deps.update).toHaveBeenCalledTimes(1);
  });

  it('changes only the profile fields, and only for the signed-in account', async () => {
    signIn('superadmin');
    await save({ ...body, email: 'other@example.com', id: 'u-other', status: 'active' });
    expect(deps.update).toHaveBeenCalledTimes(1);
    const [arg] = deps.update.mock.calls[0] as unknown as [
      { where: unknown; data: Record<string, unknown> },
    ];
    expect(arg.where).toEqual({ id: 'u-superadmin' });
    expect(Object.keys(arg.data).sort()).toEqual([
      'firstName',
      'lastName',
      'name',
      'phone',
      'storeUrl',
    ]);
  });

  it('saves a super admin profile with no storeUrl field at all', async () => {
    signIn('superadmin');
    const { storeUrl: _omit, ...withoutStoreUrl } = body;
    const res = await save(withoutStoreUrl);
    expect(res.status).toBe(200);
  });

  it('stores a normalized store URL when a super admin gives one', async () => {
    signIn('superadmin');
    const res = await save({ ...body, storeUrl: 'www.Example.co.uk/' });
    expect(res.status).toBe(200);
    expect(deps.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ storeUrl: 'https://www.example.co.uk' }),
      }),
    );
  });

  it('still refuses a customer profile without a store URL, with the field message', async () => {
    signIn('user');
    const res = await save(body);
    expect(res.status).toBe(400);
    const json = (await res.json()) as {
      error: { code: string; details: { fieldErrors: Record<string, string[]> } };
    };
    expect(json.error.code).toBe('VALIDATION_ERROR');
    expect(json.error.details.fieldErrors).toEqual({ storeUrl: ['Enter your store URL'] });
    expect(deps.update).not.toHaveBeenCalled();
    expect(deps.updateUser).not.toHaveBeenCalled();
  });

  it('ignores a role claimed in the request body', async () => {
    signIn('user');
    const res = await save({ ...body, role: 'superadmin' });
    expect(res.status).toBe(400);
    expect(deps.update).not.toHaveBeenCalled();
  });

  it('refuses a suspended admin without a store URL (acts as a customer)', async () => {
    signIn(effectiveRole('admin', 'suspended') as Role, 'suspended');
    const res = await save(body);
    expect(res.status).toBe(400);
    expect(deps.update).not.toHaveBeenCalled();
  });

  it('keeps saving a customer profile with a store URL', async () => {
    signIn('user');
    const res = await save({ ...body, storeUrl: 'shop.example.com' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, storeUrl: 'https://shop.example.com' });
  });

  it('rejects an unusable store URL for every role', async () => {
    for (const role of ['user', 'superadmin'] as const) {
      signIn(role);
      const res = await save({ ...body, storeUrl: 'intranet.local' });
      expect(res.status).toBe(400);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
        'INVALID_STORE_URL',
      );
    }
    expect(deps.update).not.toHaveBeenCalled();
  });
});
