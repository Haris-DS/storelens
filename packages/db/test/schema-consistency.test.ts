import { describe, expect, it } from 'vitest';
import {
  AUDIT_STATUSES,
  CHECK_CATEGORIES,
  CHECK_METHODS,
  DEVICES,
  FINDING_STATUSES,
  LEAD_STATUSES,
  PAGE_TYPES,
  PDF_STATUSES,
  PLATFORMS,
  PROGRESS_STATES,
  USER_ROLES,
} from '@storelens/shared';
import {
  AuditStatus,
  CheckCategory,
  CheckMethod,
  Device,
  FindingStatus,
  LeadStatus,
  PageType,
  PdfStatus,
  Platform,
  ProgressState,
  UserRole,
} from '../src/index.js';
import { parseJsonColumn, parseJsonColumnOr, toJsonValue } from '../src/index.js';
import { z } from 'zod';

/**
 * The Prisma enums and the shared string unions must stay identical, otherwise values
 * validated by zod at the API boundary would be rejected by the database (or vice versa).
 */
describe('Prisma enums mirror @storelens/shared constants', () => {
  const cases: Array<[string, Record<string, string>, readonly string[]]> = [
    ['UserRole', UserRole, USER_ROLES],
    ['Platform', Platform, PLATFORMS],
    ['AuditStatus', AuditStatus, AUDIT_STATUSES],
    ['PageType', PageType, PAGE_TYPES],
    ['Device', Device, DEVICES],
    ['CheckMethod', CheckMethod, CHECK_METHODS],
    ['CheckCategory', CheckCategory, CHECK_CATEGORIES],
    ['FindingStatus', FindingStatus, FINDING_STATUSES],
    ['ProgressState', ProgressState, PROGRESS_STATES],
    ['LeadStatus', LeadStatus, LEAD_STATUSES],
    ['PdfStatus', PdfStatus, PDF_STATUSES],
  ];

  for (const [name, prismaEnum, shared] of cases) {
    it(`${name} matches`, () => {
      expect(Object.values(prismaEnum).sort()).toEqual([...shared].sort());
    });
  }
});

describe('json helpers', () => {
  const schema = z.object({ a: z.number() });
  it('parses valid JSON columns and names the column on failure', () => {
    expect(parseJsonColumn(schema, { a: 1 }, 'steps')).toEqual({ a: 1 });
    expect(() => parseJsonColumn(schema, { a: 'x' }, 'steps')).toThrow(/column "steps"/);
  });
  it('falls back instead of throwing when asked', () => {
    expect(parseJsonColumnOr(schema, null, [])).toEqual([]);
  });
  it('strips undefined values for Prisma Json inputs', () => {
    expect(toJsonValue({ a: 1, b: undefined, c: [undefined, 2] })).toEqual({ a: 1, c: [null, 2] });
  });
  it('rejects top-level null (callers must use Prisma.DbNull/JsonNull)', () => {
    expect(() => toJsonValue(null)).toThrow(TypeError);
  });
});
