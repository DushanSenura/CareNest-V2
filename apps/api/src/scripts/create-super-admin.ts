/**
 * Creates the first platform administrator of a real installation:
 * `pnpm admin:create --email you@example.com --first Ada --last Lovelace`
 */
import { parseArgs } from 'node:util';
import { createUserSchema } from '@carenest/validation';
import { PrismaService } from '../infrastructure/database/prisma.service.js';
import { AuditService } from '../modules/audit-logs/audit.service.js';
import { PasswordService } from '../modules/auth/password.service.js';
import { withApplication } from './context.js';

const { values } = parseArgs({
  args: process.argv.slice(2).filter((argument) => argument !== '--'),
  options: { email: { type: 'string' }, first: { type: 'string' }, last: { type: 'string' } },
});
const input = createUserSchema.parse({
  email: values.email,
  firstName: values.first,
  lastName: values.last,
  role: 'SUPER_ADMIN',
});

await withApplication(async (app) => {
  const prisma = app.get(PrismaService);
  const passwords = app.get(PasswordService);
  const temporaryPassword = passwords.temporary();
  const passwordHash = await passwords.hash(temporaryPassword);

  await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email: input.email,
        firstName: input.firstName,
        lastName: input.lastName,
        passwordHash,
        mustChangePassword: true,
        // The operator running this command vouches for the address.
        emailVerifiedAt: new Date(),
        assignments: { create: { roleKey: 'SUPER_ADMIN', isPrimary: true } },
      },
    });
    await app.get(AuditService).record(
      {
        category: 'ACCOUNT',
        action: 'account.created',
        resourceType: 'user',
        resourceId: user.id,
        severity: 'WARNING',
        metadata: { role: 'SUPER_ADMIN', source: 'command_line' },
      },
      null,
      tx,
    );
  });
  process.stdout.write(
    `Created ${input.email}\nTemporary password (shown once): ${temporaryPassword}\n`,
  );
});
