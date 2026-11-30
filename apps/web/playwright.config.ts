import { defineConfig, devices } from '@playwright/test';

/**
 * E2E against a running stack (web + worker + fixture store). See e2e/README.md.
 * BASE_URL defaults to the dev server started by `pnpm e2e:stack`.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 240_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  // Chromium only: CI installs Chromium (WebKit was never installed, so the old iPhone project
  // could not launch). Each project gets its own client IP so the audit rate limits of one run
  // (anonymous 3/day, burst 6/10 min — keyed by IP) do not leak into the other.
  projects: [
    {
      name: 'mobile',
      use: { ...devices['Pixel 7'], extraHTTPHeaders: { 'x-forwarded-for': '203.0.113.10' } },
    },
    {
      name: 'desktop',
      use: {
        ...devices['Desktop Chrome'],
        extraHTTPHeaders: { 'x-forwarded-for': '203.0.113.20' },
      },
    },
  ],
});
