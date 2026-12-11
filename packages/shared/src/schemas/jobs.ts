import { z } from 'zod';
import { ReportDocumentSchema } from '../report-documents';

/** BullMQ queue names. */
export const QUEUE_NAMES = {
  audit: 'audit',
  pdf: 'pdf',
  maintenance: 'maintenance',
} as const;
export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

export const AuditJobDataSchema = z.object({
  auditId: z.string().min(1),
});
export type AuditJobData = z.infer<typeof AuditJobDataSchema>;

export const PdfJobDataSchema = z.object({
  auditId: z.string().min(1),
  /** Which document of the report pack to render; jobs queued before the pack mean the full report. */
  document: ReportDocumentSchema.default('audit'),
  /**
   * When this render was requested: the `requestedAt` the web app stamped on the document's row.
   * The worker only records the render while the row still holds this request, so a render the
   * merchant superseded (for example by changing the audit's market) is never marked ready.
   * Jobs queued by older web releases carry none.
   */
  requestedAt: z.iso.datetime().optional(),
});
export type PdfJobData = z.infer<typeof PdfJobDataSchema>;

export const MaintenanceJobDataSchema = z.object({
  task: z.enum(['retention_cleanup', 'sync_check_definitions', 'delete_audit_assets']),
  /** delete_audit_assets: audits deleted by an admin whose stored files should be removed. */
  auditIds: z.array(z.string().min(1).max(64)).max(5000).optional(),
});
export type MaintenanceJobData = z.infer<typeof MaintenanceJobDataSchema>;
