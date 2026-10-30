import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    setupFiles: ['./test/setup.ts'],
    // Chromium startup + fixture renders: allow generous per-test time in CI.
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
