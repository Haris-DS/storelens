/**
 * Seed (PRD §0: seed data lives only here and in tests).
 * - Syncs CheckDefinition rows from the code registry (idempotent).
 * No demo audits or fake findings are ever inserted: reports must come from real crawls.
 */
import { ALL_CHECKS } from '@storelens/checks';
import { syncCheckDefinitions } from '@storelens/db';
import { prisma } from '../lib';

const db = prisma();
try {
  const result = await syncCheckDefinitions(
    db,
    ALL_CHECKS.map((c) => c.meta),
  );
  console.log(`Check definitions: ${result.upserted} upserted, ${result.disabled} disabled.`);
} finally {
  await db.$disconnect();
}
