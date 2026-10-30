import { hoursForCheck, type CheckDefinitionMeta } from '@storelens/shared';
import type { Prisma, PrismaClient } from '../generated/prisma/client';
import { toJsonValue } from './json';

export interface SyncChecksResult {
  upserted: number;
  disabled: number;
}

/** Columns derived from the code registry; identical for create and update so they stay in sync. */
function definitionColumns(d: CheckDefinitionMeta) {
  return {
    category: d.category,
    pageType: d.pageType,
    method: d.method,
    defaultImpact: d.defaultImpact,
    defaultEffort: d.defaultEffort,
    appliesTo: [...d.appliesTo],
    devices: [...d.devices],
    tags: [...d.tags],
    title: d.title,
    whyItMatters: d.whyItMatters,
    fixGuideTemplate: toJsonValue(d.fixGuide),
    version: d.version,
    enabled: true,
    // Phase 2: sourced uplift range (B1) and implementation owner/hours (B3). The admin
    // override column is deliberately not touched here.
    uplift: d.uplift ? toJsonValue(d.uplift) : (null as Prisma.NullableJsonNullValueInput | null),
    ownerType: d.ownerType,
    hoursEstimate: hoursForCheck(d),
  };
}

/**
 * Upsert `CheckDefinition` rows from the code registry (code is the source of truth).
 * Checks no longer present in code are disabled, not deleted, so historical findings keep
 * their foreign key.
 */
export async function syncCheckDefinitions(
  prisma: PrismaClient,
  definitions: readonly CheckDefinitionMeta[],
): Promise<SyncChecksResult> {
  const ids = new Set(definitions.map((d) => d.id));

  // One round trip per upsert inside the transaction: with a remote database (e.g. a worker
  // started far from the region) Prisma's defaults (maxWait 2 s, timeout 5 s) are too tight.
  const transactionOptions = { maxWait: 20_000, timeout: 120_000 };

  await prisma.$transaction(
    definitions.map((d) => {
      const columns = definitionColumns(d);
      return prisma.checkDefinition.upsert({
        where: { id: d.id },
        create: {
          id: d.id,
          ...columns,
          uplift: columns.uplift ?? undefined,
        },
        update: {
          ...columns,
          // Prisma distinguishes "set NULL" from "leave unchanged" for JSON columns.
          uplift: columns.uplift ?? { set: null },
        },
      });
    }),
    transactionOptions,
  );

  const disabled = await prisma.checkDefinition.updateMany({
    where: { id: { notIn: [...ids] }, enabled: true },
    data: { enabled: false },
  });

  return { upserted: definitions.length, disabled: disabled.count };
}
