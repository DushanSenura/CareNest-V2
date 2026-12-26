/** Organization choices and the platform's backup policy. */
import { z } from 'zod';

const optional = (max: number) =>
  z.union([z.literal('').transform(() => null), z.string().trim().max(max)]).nullable();

export const organizationSettingsSchema = z.strictObject({
  displayName: optional(120),
  defaultTimezone: z.union([
    z.literal('').transform(() => null),
    z
      .string()
      .max(64)
      .refine((value) => {
        try {
          new Intl.DateTimeFormat('en', { timeZone: value });
          return true;
        } catch {
          return false;
        }
      }, 'Enter a time zone such as Asia/Colombo'),
    z.null(),
  ]),
  offlineCare: z.boolean(),
  carePlanSecondReview: z.boolean(),
  /** Zero when nothing has been saved yet. */
  version: z.number().int().min(0),
});

export const backupPolicySchema = z.strictObject({
  everyHours: z.number('Enter a number').int().min(1).max(168),
  /** Zero keeps every backup. */
  keepDays: z.number('Enter a number').int().min(0).max(3650),
  version: z.number().int().min(0),
});
export const backupPolicyDefaults = { everyHours: 24, keepDays: 0 };
/** Pruning never leaves fewer verified backups than this. */
export const BACKUPS_ALWAYS_KEPT = 7;

export type OrganizationSettingsInput = z.output<typeof organizationSettingsSchema>;
export type BackupPolicyInput = z.output<typeof backupPolicySchema>;
