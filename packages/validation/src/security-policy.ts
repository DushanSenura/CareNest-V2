/**
 * Platform sign-in policy. Every value can only make the built-in behaviour stricter, so the
 * defaults below are that behaviour.
 */
import { z } from 'zod';

const whole = (min: number, max: number) =>
  z.number('Enter a number').int().min(min, `At least ${min}`).max(max, `At most ${max}`);

export const securityPolicyShape = {
  /** Privileged roles must turn on two-step verification before doing anything else. */
  mfaForPrivileged: z.boolean(),
  passwordMinLength: whole(12, 20),
  idleMinutes: whole(5, 30),
  absoluteHours: whole(1, 12),
  rememberedDays: whole(1, 30),
  /** Audit records are never deleted; older ones are due for archiving. */
  auditRetentionYears: whole(1, 30),
};
export const securityPolicySchema = z.strictObject({
  ...securityPolicyShape,
  version: z.number().int().min(0),
});
export const securityPolicyDefaults = {
  mfaForPrivileged: false,
  passwordMinLength: 12,
  idleMinutes: 30,
  absoluteHours: 12,
  rememberedDays: 30,
  auditRetentionYears: 7,
};

export type SecurityPolicyInput = z.output<typeof securityPolicySchema>;
export type SecurityPolicyValues = Omit<SecurityPolicyInput, 'version'>;
