/**
 * Fictional employment records, shifts and an appointment for the demonstration accounts. Pay
 * figures and the deduction rule are invented and are not statutory rates.
 */
import type { PrismaService } from '../infrastructure/database/prisma.service.js';

interface Staff {
  userId: string;
  jobTitle: string;
}

export async function seedWorkforce(
  prisma: PrismaService,
  place: { organizationId: string; facilityId: string; branchId: string },
  users: { hrId: string; financeId: string; nurseId: string; staff: Staff[] },
): Promise<void> {
  const { organizationId, facilityId, branchId } = place;
  // Seeded once; later changes made by testers are left alone.
  if (await prisma.employee.count({ where: { organizationId } })) return;

  const day = 86_400_000;
  const today = new Date(new Date().toISOString().slice(0, 10));
  const daysFromNow = (count: number) => new Date(today.getTime() + count * day);
  const year = today.getUTCFullYear();
  const department = await prisma.department.findFirst({
    where: { facilityId, code: 'CARE' },
  });

  let sequence = 0;
  for (const { userId, jobTitle } of users.staff) {
    sequence += 1;
    const employee = await prisma.employee.create({
      data: {
        organizationId,
        userId,
        facilityId,
        departmentId: department?.id ?? null,
        number: `EMP-${year}-${String(sequence).padStart(4, '0')}`,
        jobTitle,
        category: 'FULL_TIME',
        status: 'ACTIVE',
        startedOn: new Date('2024-01-01T00:00:00Z'),
        salaries: {
          create: {
            effectiveFrom: new Date('2024-01-01T00:00:00Z'),
            payType: 'MONTHLY',
            currency: 'LKR',
            basicAmount: 100_000,
            overtimeRate: 600,
            components: [{ label: 'Meal allowance', kind: 'ALLOWANCE', amount: 5000 }],
            note: 'Invented for demonstration',
            recordedById: users.hrId,
          },
        },
        leaveBalances: {
          create: { year, type: 'ANNUAL', entitledDays: 14, setById: users.hrId },
        },
      },
    });
    if (userId === users.nurseId) {
      await prisma.staffCredential.create({
        data: {
          employeeId: employee.id,
          kind: 'CERTIFICATION',
          name: 'First aid (fictional)',
          status: 'COMPLETED',
          completedOn: daysFromNow(-340),
          expiresOn: daysFromNow(25),
          recordedById: users.hrId,
        },
      });
    }
  }
  await prisma.referenceCounter.upsert({
    where: { organizationId_kind_year: { organizationId, kind: 'EMP', year } },
    create: { organizationId, kind: 'EMP', year, value: sequence },
    update: { value: sequence },
  });

  await prisma.payrollRule.create({
    data: {
      organizationId,
      name: 'Demonstration deduction',
      kind: 'EMPLOYEE_DEDUCTION',
      method: 'PERCENT',
      base: 'BASIC',
      rate: 5,
      effectiveFrom: new Date('2024-01-01T00:00:00Z'),
      basis: 'Invented for demonstration. Not a statutory rate.',
      status: 'APPROVED',
      proposedById: users.hrId,
      approvedById: users.financeId,
      approvedAt: new Date(),
    },
  });

  const pattern = await prisma.shiftPattern.create({
    data: {
      organizationId,
      facilityId,
      name: 'Morning',
      kind: 'MORNING',
      startTime: '07:00',
      endTime: '15:00',
      requiredStaff: 2,
    },
  });
  // The demonstration facility keeps Sri Lanka time, five and a half hours ahead of UTC.
  const at = (date: Date, hour: number, minute = 0) =>
    new Date(date.getTime() + (hour * 60 + minute - 330) * 60_000);
  for (let offset = 1; offset <= 7; offset += 1) {
    const date = daysFromNow(offset);
    await prisma.shift.create({
      data: {
        organizationId,
        facilityId,
        branchId,
        patternId: pattern.id,
        shiftDate: date,
        startTime: '07:00',
        endTime: '15:00',
        startsAt: at(date, 7),
        endsAt: at(date, 15),
        userId: users.nurseId,
        createdById: users.hrId,
      },
    });
  }

  const resident = await prisma.resident.findUnique({
    where: { organizationId_reference: { organizationId, reference: 'RES-DEMO-001' } },
  });
  if (resident?.status === 'ACTIVE') {
    const date = daysFromNow(2);
    await prisma.appointment.create({
      data: {
        organizationId,
        facilityId,
        branchId: resident.branchId,
        residentId: resident.id,
        category: 'MEDICAL',
        title: 'Routine check-up (fictional)',
        location: 'Clinic room',
        startsAt: at(date, 10),
        endsAt: at(date, 10, 30),
        createdById: users.nurseId,
        attendees: { create: { userId: users.nurseId } },
        events: { create: { kind: 'BOOKED', userId: users.nurseId } },
      },
    });
  }
}
