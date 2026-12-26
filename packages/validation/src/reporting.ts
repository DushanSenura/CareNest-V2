/** Reports, saved reports, access reviews and security administration. */
import { z } from 'zod';
import { paginationQuerySchema } from './pagination.js';

const required = (max: number) => z.string().trim().min(1, 'Required').max(max);
const date = z.iso.date('Enter a date');
const version = z.number().int().min(1);

export const REPORT_FORMATS = ['CSV', 'XLSX', 'PDF'] as const;
export const REPORT_SCHEDULES = ['NONE', 'DAILY', 'WEEKLY', 'MONTHLY'] as const;

const range = { from: date, to: date };
const ordered = (v: { from: string; to: string }) =>
  v.from <= v.to && Date.parse(v.to) - Date.parse(v.from) <= 366 * 86_400_000;
const RANGE = { path: ['to'], message: 'Choose up to a year, ending after it starts' };

export const reportQuerySchema = z
  .strictObject({ ...range, facilityId: z.uuid().optional(), branchId: z.uuid().optional() })
  .refine(ordered, RANGE);
export const reportExportSchema = z
  .strictObject({
    ...range,
    facilityId: z.uuid().optional(),
    branchId: z.uuid().optional(),
    format: z.enum(REPORT_FORMATS),
  })
  .refine(ordered, RANGE);

const savedShape = {
  name: required(120),
  reportKey: required(60),
  days: z.coerce.number('Enter a number').int().min(1).max(366),
  format: z.enum(REPORT_FORMATS),
  schedule: z.enum(REPORT_SCHEDULES),
};
export const createSavedReportSchema = z.strictObject(savedShape);
export const updateSavedReportSchema = z.strictObject({
  name: savedShape.name,
  days: savedShape.days,
  format: savedShape.format,
  schedule: savedShape.schedule,
  active: z.boolean(),
  version,
});

export const createAccessReviewSchema = z.strictObject({
  title: required(160),
  dueOn: date,
});
export const accessDecisionSchema = z
  .strictObject({ decision: z.enum(['KEEP', 'REVOKE']), note: z.string().trim().max(500) })
  .refine((v) => v.decision === 'KEEP' || !!v.note, {
    path: ['note'],
    message: 'Say why the access is removed',
  });

export const securityQuerySchema = paginationQuerySchema.extend({
  state: z.enum(['open', 'all']).default('open'),
});
export const acknowledgeSchema = z.strictObject({ note: required(500) });

export type ReportQuery = z.output<typeof reportQuerySchema>;
export type ReportExportInput = z.output<typeof reportExportSchema>;
export type CreateSavedReportInput = z.output<typeof createSavedReportSchema>;
export type UpdateSavedReportInput = z.output<typeof updateSavedReportSchema>;
export type CreateAccessReviewInput = z.output<typeof createAccessReviewSchema>;
export type AccessDecisionInput = z.output<typeof accessDecisionSchema>;
export type SecurityQuery = z.output<typeof securityQuerySchema>;
export type AcknowledgeInput = z.output<typeof acknowledgeSchema>;
