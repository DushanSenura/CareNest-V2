/** Releases scheduled work when employment or residency ends. */
import type { Prisma } from '../../generated/prisma/client.js';
import { toDate } from '../residents/records.js';

/**
 * Someone leaving keeps work up to their last day. Later shifts become open, waiting swaps and
 * later leave are cancelled, and unfinished tasks are handed back.
 */
export async function releaseStaff(
  tx: Prisma.TransactionClient,
  {
    employeeId,
    userId,
    lastDay,
    actorId,
  }: { employeeId: string; userId: string; lastDay: string; actorId: string },
): Promise<void> {
  const after = { gt: toDate(lastDay) };
  await tx.shiftSwap.updateMany({
    where: {
      status: { in: ['PENDING_COLLEAGUE', 'PENDING_APPROVAL'] },
      OR: [{ requestedById: userId }, { toUserId: userId }],
    },
    data: { status: 'CANCELLED', decidedAt: new Date(), decidedById: actorId },
  });
  await tx.shift.updateMany({
    where: { userId, status: 'SCHEDULED', shiftDate: after },
    data: { userId: null, version: { increment: 1 } },
  });
  await tx.leaveRequest.updateMany({
    where: { employeeId, status: { in: ['PENDING', 'APPROVED'] }, startsOn: after },
    data: { status: 'CANCELLED', version: { increment: 1 } },
  });
  await tx.careTask.updateMany({
    where: { assigneeId: userId, status: { in: ['OPEN', 'IN_PROGRESS'] } },
    data: { assigneeId: null, version: { increment: 1 } },
  });
}

/** Appointments still to come are cancelled when a resident leaves or moves. */
export async function releaseAppointments(
  tx: Prisma.TransactionClient,
  { residentId, ended, actorId }: { residentId: string; ended: boolean; actorId: string },
): Promise<void> {
  const note = ended ? 'The residency ended.' : 'The resident moved to another facility.';
  const upcoming = await tx.appointment.findMany({
    where: { residentId, status: 'SCHEDULED', startsAt: { gt: new Date() } },
    select: { id: true },
  });
  for (const { id } of upcoming) {
    await tx.appointment.update({
      where: { id },
      data: { status: 'CANCELLED', outcome: note, version: { increment: 1 } },
    });
    await tx.appointmentEvent.create({
      data: { appointmentId: id, kind: 'CANCELLED', note, userId: actorId },
    });
  }
}
