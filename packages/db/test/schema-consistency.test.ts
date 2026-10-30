import { describe, expect, it } from 'vitest';
import {
  AUDIT_KINDS,
  AUDIT_STATUSES,
  CHECK_CATEGORIES,
  CHECK_METHODS,
  DEVICES,
  EXPERIMENT_METRICS,
  EXPERIMENT_STATUSES,
  FINDING_STATUSES,
  INSIGHT_KINDS,
  INSIGHT_SEVERITIES,
  LEAD_STATUSES,
  METRICS_SOURCES,
  OWNER_TYPES,
  PAGE_TYPES,
  PDF_STATUSES,
  PLATFORMS,
  PROGRESS_STATES,
  SCHEDULE_CADENCES,
  STORE_VERTICALS,
  UPLIFT_METRICS,
  USER_ROLES,
} from '@storelens/shared';
import {
  AuditKind,
  AuditStatus,
  CheckCategory,
  CheckMethod,
  Device,
  ExperimentMetric,
  ExperimentStatus,
  FindingStatus,
  InsightKind,
  InsightSeverity,
  LeadStatus,
  MetricsSource,
  OwnerType,
  PageType,
  PdfStatus,
  Platform,
  ProgressState,
  ScheduleCadence,
  StoreVertical,
  UpliftMetric,
  UserRole,
} from '../src/index';
import { parseJsonColumn, parseJsonColumnOr, toJsonValue } from '../src/index';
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
    // Phase 2
    ['AuditKind', AuditKind, AUDIT_KINDS],
    ['OwnerType', OwnerType, OWNER_TYPES],
    ['UpliftMetric', UpliftMetric, UPLIFT_METRICS],
    ['MetricsSource', MetricsSource, METRICS_SOURCES],
    ['InsightKind', InsightKind, INSIGHT_KINDS],
    ['InsightSeverity', InsightSeverity, INSIGHT_SEVERITIES],
    ['ExperimentStatus', ExperimentStatus, EXPERIMENT_STATUSES],
    ['ExperimentMetric', ExperimentMetric, EXPERIMENT_METRICS],
    ['ScheduleCadence', ScheduleCadence, SCHEDULE_CADENCES],
    ['StoreVertical', StoreVertical, STORE_VERTICALS],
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
