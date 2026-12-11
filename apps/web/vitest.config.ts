import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  // tsconfig keeps JSX for Next.js ("preserve"); tests that render components need it compiled.
  oxc: { jsx: { runtime: 'automatic' } },
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    env: {
      AUTH_SECRET: 'test-secret-test-secret-test-secret-1234',
      NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
    },
  },
});
