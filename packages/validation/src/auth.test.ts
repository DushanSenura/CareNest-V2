import { describe, expect, it } from 'vitest';
import { loginSchema, newPasswordSchema, passwordContainsEmail } from './auth.js';
import { createFacilitySchema, createUserSchema } from './organizations.js';

describe('password policy', () => {
  it.each(['short-pass1', 'aaaaaaaaaaaaaaaa', 'x'.repeat(129)])('rejects %s', (password) => {
    expect(newPasswordSchema.safeParse(password).success).toBe(false);
  });

  it('accepts a long passphrase without composition rules', () => {
    expect(newPasswordSchema.safeParse('quiet harbour lantern').success).toBe(true);
  });

  it('detects the email name inside a password', () => {
    expect(passwordContainsEmail('Dr.Perera-2026!', 'dr.perera@example.test')).toBe(true);
    expect(passwordContainsEmail('quiet harbour lantern', 'amy@example.test')).toBe(false);
  });
});

describe('request schemas', () => {
  it('normalises email addresses', () => {
    expect(loginSchema.parse({ email: '  Nurse@Example.TEST ', password: 'x' }).email).toBe(
      'nurse@example.test',
    );
  });

  it('rejects unknown fields, so clients cannot set protected columns', () => {
    const result = createUserSchema.safeParse({
      email: 'a@example.test',
      firstName: 'A',
      lastName: 'B',
      role: 'NURSE',
      passwordHash: 'injected',
    });
    expect(result.success).toBe(false);
  });

  it('validates facility codes and time zones', () => {
    const base = { organizationId: '0b0f7d43-3f0e-4b8e-9d35-4a0f2f1b6a11', name: 'Facility' };
    expect(
      createFacilitySchema.parse({ ...base, code: 'north-1', timezone: 'Asia/Colombo' }).code,
    ).toBe('NORTH-1');
    expect(
      createFacilitySchema.safeParse({ ...base, code: 'N1', timezone: 'Mars/Base' }).success,
    ).toBe(false);
  });
});
