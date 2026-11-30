import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const { isEnabled, parseFlag } = await import('@/lib/features');

describe('parseFlag', () => {
  it('honours explicit values', () => {
    expect(parseFlag('true', 'production')).toBe(true);
    expect(parseFlag('1', 'production')).toBe(true);
    expect(parseFlag('false', 'development')).toBe(false);
    expect(parseFlag('0', 'development')).toBe(false);
  });

  it('defaults to off in production and on elsewhere', () => {
    expect(parseFlag(undefined, 'production')).toBe(false);
    expect(parseFlag('', 'production')).toBe(false);
    expect(parseFlag(undefined, 'development')).toBe(true);
    expect(parseFlag('maybe', 'test')).toBe(true);
  });
});

describe('isEnabled', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('turns dashboards off when the shell is off', () => {
    vi.stubEnv('FEATURE_APP_SHELL', 'false');
    vi.stubEnv('FEATURE_ANALYTICS', 'true');
    expect(isEnabled('analytics')).toBe(false);
  });

  it('keeps everything off in production unless enabled', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(isEnabled('appShell')).toBe(false);
    vi.stubEnv('FEATURE_APP_SHELL', 'true');
    vi.stubEnv('FEATURE_DEMOGRAPHICS', 'true');
    expect(isEnabled('demographics')).toBe(true);
    expect(isEnabled('analytics')).toBe(false);
  });
});
