import path from 'node:path';
import { config as loadEnv } from 'dotenv';
import { defineConfig } from 'prisma/config';

// The monorepo keeps a single .env at the repository root.
loadEnv({ path: path.resolve(import.meta.dirname, '../../.env'), quiet: true });

/**
 * Migrations use the direct (non-pooled) connection; the runtime client uses DATABASE_URL.
 * The docker-compose default lets `prisma validate` / `prisma generate` run without a .env.
 */
const LOCAL_DEFAULT_URL = 'postgresql://postgres:postgres@localhost:5432/storelens';
const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? LOCAL_DEFAULT_URL;

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    // Seed data lives in /scripts/seed (PRD §0).
    seed: 'pnpm --filter @storelens/scripts run seed',
  },
  datasource: { url },
});
