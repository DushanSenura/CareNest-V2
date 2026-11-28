import { z } from 'zod';

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('Enter a valid email address').max(254));

/** Length-based policy; composition rules push people towards predictable passwords. */
export const newPasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters`)
  .max(PASSWORD_MAX_LENGTH, `Use at most ${PASSWORD_MAX_LENGTH} characters`)
  .refine((value) => new Set(value).size >= 5, 'Use more varied characters');

/** True when a password is built around the account's own email name. */
export function passwordContainsEmail(password: string, email: string): boolean {
  const name = email.split('@')[0]?.toLowerCase() ?? '';
  return name.length >= 4 && password.toLowerCase().includes(name);
}

const token = z.string().min(20).max(200);
const totpCode = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'Enter the 6-digit code');

export const loginSchema = z.strictObject({
  email: emailSchema,
  // No policy here: sign-in must not reveal the rules an existing password satisfies.
  password: z.string().min(1, 'Enter your password').max(PASSWORD_MAX_LENGTH),
  rememberMe: z.boolean().default(false),
});

export const mfaVerifySchema = z.strictObject({
  challengeToken: token,
  /** A 6-digit authenticator code or a recovery code. */
  code: z.string().trim().min(6).max(20),
});

export const forgotPasswordSchema = z.strictObject({ email: emailSchema });

export const resetPasswordSchema = z.strictObject({ token, password: newPasswordSchema });

export const verifyEmailSchema = z.strictObject({ token });

export const changePasswordSchema = z.strictObject({
  currentPassword: z.string().min(1, 'Enter your current password').max(PASSWORD_MAX_LENGTH),
  newPassword: newPasswordSchema,
});

export const mfaSetupSchema = z.strictObject({
  password: z.string().min(1, 'Enter your password').max(PASSWORD_MAX_LENGTH),
});

export const mfaEnableSchema = z.strictObject({ code: totpCode });

export const mfaDisableSchema = z.strictObject({
  password: z.string().min(1, 'Enter your password').max(PASSWORD_MAX_LENGTH),
  code: totpCode,
});

export const switchContextSchema = z.strictObject({
  assignmentId: z.uuid(),
  facilityId: z.uuid().nullish(),
  branchId: z.uuid().nullish(),
});

export type LoginInput = z.input<typeof loginSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type SwitchContextInput = z.infer<typeof switchContextSchema>;
