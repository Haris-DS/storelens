import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
// The rules under test are pure; stub the modules that would open DB/cookie/queue connections.
vi.mock('@/lib/db', () => ({ db: () => ({}) }));
vi.mock('@/lib/auth', () => ({ currentUser: async () => null }));
vi.mock('@/lib/queue', () => ({ enqueueAudit: async () => null }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));

const { decideStoreOwnership } = await import('@/lib/access');
const { decideCacheReuse, pickCachedAudit } = await import('@/lib/audits');

const facts = (over: Partial<Parameters<typeof decideStoreOwnership>[0]> = {}) => ({
  storeExists: true,
  storeOrgId: null,
  metricsUpdatedBy: null,
  userOrgId: 'org-a',
  userAuditedStore: true,
  ...over,
});

describe('decideStoreOwnership (cross-tenant store data)', () => {
  it('the owning organization owns the store; nobody else does', () => {
    expect(decideStoreOwnership(facts({ storeOrgId: 'org-a' }), 'u-a')).toBe('owner');
    expect(decideStoreOwnership(facts({ storeOrgId: 'org-b' }), 'u-a')).toBe('denied');
  });

  it('auditing someone else’s store never grants their metrics', () => {
    // Store already owned by B: A audited it (even with force) → denied.
    expect(
      decideStoreOwnership(facts({ storeOrgId: 'org-b', userAuditedStore: true }), 'u-a'),
    ).toBe('denied');
    // Legacy unowned store whose metrics B entered → denied for A.
    expect(decideStoreOwnership(facts({ metricsUpdatedBy: 'u-b' }), 'u-a')).toBe('denied');
  });

  it('an unowned store can be claimed only by someone who audited it', () => {
    expect(decideStoreOwnership(facts(), 'u-a')).toBe('claimable');
    expect(decideStoreOwnership(facts({ metricsUpdatedBy: 'u-a' }), 'u-a')).toBe('claimable');
    expect(decideStoreOwnership(facts({ userAuditedStore: false }), 'u-a')).toBe('denied');
  });

  it('denies missing stores and users without an organization', () => {
    expect(decideStoreOwnership(facts({ storeExists: false }), 'u-a')).toBe('denied');
    expect(decideStoreOwnership(facts({ userOrgId: null }), 'u-a')).toBe('denied');
  });
});

describe('decideCacheReuse (never hand out an audit the requester cannot open)', () => {
  const anon = { userId: null, holdsClaim: false };

  it('reuses audits the requester already has access to', () => {
    expect(
      decideCacheReuse({ userId: 'u1', claimTokenHash: null }, { userId: 'u1', holdsClaim: false }),
    ).toBe('reuse');
    expect(
      decideCacheReuse({ userId: null, claimTokenHash: 'h' }, { userId: null, holdsClaim: true }),
    ).toBe('reuse');
  });

  it('skips audits owned or claimed by someone else (the old 404 bug)', () => {
    expect(decideCacheReuse({ userId: 'u2', claimTokenHash: null }, anon)).toBe('skip');
    expect(
      decideCacheReuse({ userId: 'u2', claimTokenHash: null }, { userId: 'u1', holdsClaim: false }),
    ).toBe('skip');
    expect(decideCacheReuse({ userId: null, claimTokenHash: 'h' }, anon)).toBe('skip');
    expect(
      decideCacheReuse({ userId: null, claimTokenHash: 'h' }, { userId: 'u1', holdsClaim: false }),
    ).toBe('skip');
  });

  it('claims or assigns unowned, unclaimed audits', () => {
    expect(decideCacheReuse({ userId: null, claimTokenHash: null }, anon)).toBe('claim');
    expect(
      decideCacheReuse({ userId: null, claimTokenHash: null }, { userId: 'u1', holdsClaim: false }),
    ).toBe('assign');
  });
});

describe('pickCachedAudit (the newest audit may belong to someone else)', () => {
  const mine = { id: 'mine', userId: null, claimTokenHash: 'h1', holdsClaim: true };
  const theirs = { id: 'theirs', userId: null, claimTokenHash: 'h2', holdsClaim: false };
  const free = { id: 'free', userId: null, claimTokenHash: null, holdsClaim: false };

  it('prefers an audit the requester can already open over a newer foreign one', () => {
    const pick = pickCachedAudit([theirs, mine], null);
    expect(pick?.audit.id).toBe('mine');
    expect(pick?.decision).toBe('reuse');
  });

  it('falls back to the newest claimable audit, else nothing', () => {
    expect(pickCachedAudit([theirs, free], null)?.audit.id).toBe('free');
    expect(pickCachedAudit([theirs, free], null)?.decision).toBe('claim');
    expect(pickCachedAudit([theirs], null)).toBeNull();
    expect(pickCachedAudit([], 'u1')).toBeNull();
  });
});
