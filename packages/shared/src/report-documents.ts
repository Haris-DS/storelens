import { z } from 'zod';

/**
 * The report pack: the documents a merchant can download for one audit. `audit` is the full
 * report (stored on the Audit row, as before); the other four are companions stored per type
 * (`AuditDocument`), so each type has its own PDF and one can never be served for another.
 */
export const REPORT_DOCUMENTS = [
  'audit',
  'roadmap',
  'findings',
  'experiments',
  'technical',
] as const;
export const ReportDocumentSchema = z.enum(REPORT_DOCUMENTS);
export type ReportDocument = z.infer<typeof ReportDocumentSchema>;

/** The companion documents (everything except the full report). */
export const COMPANION_DOCUMENTS = ['roadmap', 'findings', 'experiments', 'technical'] as const;
export type CompanionDocument = (typeof COMPANION_DOCUMENTS)[number];

export function isCompanionDocument(value: string): value is CompanionDocument {
  return (COMPANION_DOCUMENTS as readonly string[]).includes(value);
}

export const REPORT_DOCUMENT_TITLES: Record<ReportDocument, string> = {
  audit: 'CRO & Sales Growth Intelligence Audit',
  roadmap: '30–60–90 Day Growth Roadmap',
  findings: 'Audit Findings',
  experiments: 'Experimentation Backlog',
  technical: 'Technical Results',
};

/** What each document is for, in one line (download menu and cover notes). */
export const REPORT_DOCUMENT_PURPOSE: Record<ReportDocument, string> = {
  audit: 'The full report: scores, findings, evidence and roadmap.',
  roadmap: 'Every fix in four phases, each with its finding, action and KPI.',
  findings: 'Every finding with its evidence, and the checks that could not be verified.',
  experiments: 'A/B tests with hypothesis, primary metric, guardrails and decision rule.',
  technical: 'Engine results, page captures, coverage and what needs manual verification.',
};

/** ASCII file-name part of each document title. */
const FILE_TITLES: Record<ReportDocument, string> = {
  audit: 'CRO-Sales-Growth-Intelligence-Audit',
  roadmap: '30-60-90-Day-Growth-Roadmap',
  findings: 'Audit-Findings',
  experiments: 'Experimentation-Backlog',
  technical: 'Technical-Results',
};

/** "Café Nørd & Co." → "Cafe-Nord-Co"; empty when nothing usable is left. */
export function fileNamePart(value: string, max = 40): string {
  return value
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ø/gi, (c) => (c === 'ø' ? 'o' : 'O'))
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/, '');
}

/**
 * Download file name of a document: store, document and report date, so a saved file says
 * which store and which report it is. `Northwind-Supply-30-60-90-Day-Growth-Roadmap-2026-12-10.pdf`.
 */
export function reportFileName(input: {
  storeName: string;
  domain: string;
  document: ReportDocument;
  date: Date;
}): string {
  const store = fileNamePart(input.storeName) || fileNamePart(input.domain) || 'Store';
  const day = input.date.toISOString().slice(0, 10);
  return `${store}-${FILE_TITLES[input.document]}-${day}.pdf`;
}
