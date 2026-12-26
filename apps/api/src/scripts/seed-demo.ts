/**
 * Creates fictional tenants and one test account per role, for development and test databases,
 * and writes their sign-in details to `docs/test-accounts.md` (ignored by version control).
 * Safe to run repeatedly: the accounts are reset to the configured password. They sign in through
 * the normal form, or without a password through the development login where that is switched on. Refuses to run in production.
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ROLE_DETAILS, ROLES, type Role } from '@carenest/permissions';
import { PrismaService } from '../infrastructure/database/prisma.service.js';
import {
  DEMO_DOMAIN as DOMAIN,
  DEMO_ORGANIZATION,
  demoEmail as testEmail,
  demoLocalPart as localPart,
} from '../modules/auth/development-accounts.js';
import { PasswordService } from '../modules/auth/password.service.js';
import { withApplication } from './context.js';
import { seedBusiness } from './seed-business.js';
import { seedDailyLife } from './seed-daily-life.js';
import { seedFamily } from './seed-family.js';
import { seedResidents } from './seed-residents.js';
import { seedWorkforce } from './seed-workforce.js';

/** Used by earlier versions of this script; such accounts are renamed, not duplicated. */
const FORMER_DOMAIN = 'demo.carenest.example';

function accountsDocument(password: string): string {
  const rows = ROLES.map((role, index) => {
    const { label, portalPath } = ROLE_DETAILS[role];
    return `| ${index + 1} | ${label} | ${testEmail(role)} | \`${password}\` | ${portalPath} |`;
  });
  return [
    '# CareNest test accounts',
    '',
    '> **Local development only.** This file contains passwords. It is excluded from version',
    '> control and must not be shared or copied into a real installation.',
    '',
    'Sign in at http://localhost:3000/login. All accounts are fictional and share one password,',
    'taken from `DEMO_PASSWORD` in `.env`.',
    '',
    '| # | Role | Email | Password | Opens |',
    '| --- | --- | --- | --- | --- |',
    ...rows,
    '',
    'To reset the accounts, or after changing `DEMO_PASSWORD`, run `pnpm db:seed`. That also',
    'rewrites this file. Passwords changed inside the application are reset the same way.',
    '',
    `Note: \`${DOMAIN}\` is a public domain name that this project may not own. Email is captured`,
    'locally by Mailpit. Never point a development system with these accounts at a real mail server.',
    '',
  ].join('\n');
}

await withApplication(async (app, env) => {
  if (env.NODE_ENV === 'production' || !env.DEMO_PASSWORD) {
    throw new Error('Test accounts require DEMO_PASSWORD outside production.');
  }
  const prisma = app.get(PrismaService);
  const passwordHash = await app.get(PasswordService).hash(env.DEMO_PASSWORD);

  const organization = await prisma.organization.upsert({
    where: { slug: DEMO_ORGANIZATION },
    create: { slug: DEMO_ORGANIZATION, name: 'Demo Care Group (fictional)' },
    update: {},
  });
  const facility = await prisma.facility.upsert({
    where: { organizationId_code: { organizationId: organization.id, code: 'LAKESIDE' } },
    create: {
      organizationId: organization.id,
      code: 'LAKESIDE',
      name: 'Lakeside House (fictional)',
      timezone: 'Asia/Colombo',
      capacity: 40,
    },
    update: {},
  });
  const branch = await prisma.branch.upsert({
    where: { facilityId_code: { facilityId: facility.id, code: 'MAIN' } },
    create: {
      organizationId: organization.id,
      facilityId: facility.id,
      code: 'MAIN',
      name: 'Main Wing',
    },
    update: {},
  });

  for (const role of ROLES) {
    const { level, label } = ROLE_DETAILS[role];
    const email = testEmail(role);
    const former = `${localPart(role)}@${FORMER_DOMAIN}`;
    if (!(await prisma.user.findUnique({ where: { email } }))) {
      await prisma.user.updateMany({ where: { email: former }, data: { email } });
    }
    const placed = level === 'facility' || level === 'branch';
    const assignment = {
      isPrimary: true,
      roleKey: role,
      organizationId: level === 'platform' ? null : organization.id,
      facilityId: placed ? facility.id : null,
      branchId: level === 'branch' ? branch.id : null,
    };
    const account = {
      firstName: 'Demo',
      lastName: label,
      passwordHash,
      status: 'ACTIVE' as const,
      mustChangePassword: false,
      emailVerifiedAt: new Date(),
      failedLoginCount: 0,
      lockedUntil: null,
      mfaSecret: null,
      mfaEnabledAt: null,
    };
    await prisma.user.upsert({
      where: { email },
      create: { ...account, email, assignments: { create: assignment } },
      update: { ...account, assignments: { deleteMany: {}, create: assignment } },
    });
  }

  const idOf = async (role: Role) =>
    (await prisma.user.findUniqueOrThrow({ where: { email: testEmail(role) } })).id;
  await seedResidents(
    prisma,
    { organizationId: organization.id, facilityId: facility.id, branchId: branch.id },
    {
      caregiverId: await idOf('CAREGIVER'),
      adminId: await idOf('ADMIN'),
      managerId: await idOf('CARE_MANAGER'),
      nurseId: await idOf('NURSE'),
      doctorId: await idOf('DOCTOR'),
      physiotherapistId: await idOf('PHYSIOTHERAPIST'),
      pharmacistId: await idOf('PHARMACIST'),
    },
  );

  const staff = [];
  // Employment records for everyone based at the facility, plus HR and finance.
  for (const key of ROLES.filter((r) => r !== 'SUPER_ADMIN' && r !== 'GUEST')) {
    staff.push({ userId: await idOf(key), jobTitle: ROLE_DETAILS[key].label });
  }
  await seedWorkforce(
    prisma,
    { organizationId: organization.id, facilityId: facility.id, branchId: branch.id },
    {
      hrId: await idOf('HR_MANAGER'),
      financeId: await idOf('FINANCE_OFFICER'),
      nurseId: await idOf('NURSE'),
      staff,
    },
  );

  await seedDailyLife(
    prisma,
    { organizationId: organization.id, facilityId: facility.id },
    {
      kitchenId: await idOf('KITCHEN_MANAGER'),
      nutritionistId: await idOf('NUTRITIONIST'),
      coordinatorId: await idOf('ACTIVITIES_COORDINATOR'),
    },
  );

  await seedBusiness(
    prisma,
    { organizationId: organization.id, facilityId: facility.id },
    { storesId: await idOf('INVENTORY_OFFICER') },
  );

  await seedFamily(
    prisma,
    { organizationId: organization.id, facilityId: facility.id },
    {
      guestId: await idOf('GUEST'),
      adminId: await idOf('ADMIN'),
      nurseId: await idOf('NURSE'),
    },
  );

  // Only the development seed writes the document; test runs use their own database.
  if (env.NODE_ENV === 'development') {
    const document = fileURLToPath(new URL('../../../../docs/test-accounts.md', import.meta.url));
    writeFileSync(document, accountsDocument(env.DEMO_PASSWORD), { mode: 0o600 });
  }
  process.stdout.write(`Seeded ${ROLES.length} test accounts.\n`);
});
