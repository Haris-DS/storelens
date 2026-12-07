import { describe, expect, it } from 'vitest';
import { browserEnv, browserLaunchOptions } from '../../src/browser/launch-options';

const workerEnv = {
  PATH: '/usr/bin',
  HOME: '/home/runner',
  TZ: 'UTC',
  DATABASE_URL: 'postgresql://secret',
  REDIS_URL: 'rediss://secret',
  STORAGE_SECRET_KEY: 'secret',
  GOOGLE_GENERATIVE_AI_API_KEY: 'secret',
  GITHUB_TOKEN: 'secret',
};

describe('browser launch options', () => {
  it('passes only an allowlisted environment to Chromium', () => {
    expect(browserEnv(workerEnv)).toEqual({ PATH: '/usr/bin', HOME: '/home/runner', TZ: 'UTC' });
  });

  it('keeps the sandbox on unless explicitly disabled', () => {
    const on = browserLaunchOptions({ args: ['--no-first-run'] }, workerEnv);
    expect(on).toMatchObject({ headless: true, chromiumSandbox: true, args: ['--no-first-run'] });
    expect(JSON.stringify(on.env)).not.toContain('secret');
    expect(browserLaunchOptions({ sandbox: false }, workerEnv).chromiumSandbox).toBe(false);
  });
});
