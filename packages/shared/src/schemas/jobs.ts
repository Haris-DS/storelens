import { z } from 'zod';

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
});
export type PdfJobData = z.infer<typeof PdfJobDataSchema>;

export const MaintenanceJobDataSchema = z.object({
  task: z.enum(['retention_cleanup', 'sync_check_definitions', 'delete_audit_assets']),
  /** delete_audit_assets: audits deleted by an admin whose stored files should be removed. */
  auditIds: z.array(z.string().min(1).max(64)).max(5000).optional(),
});
export type MaintenanceJobData = z.infer<typeof MaintenanceJobDataSchema>;
