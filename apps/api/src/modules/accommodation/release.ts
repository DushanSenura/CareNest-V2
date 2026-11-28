/** Frees beds when a residency changes. Used inside the transaction that changes it. */
import type { Prisma } from '../../generated/prisma/client.js';
import { toDate } from '../residents/records.js';

interface Release {
  residentId: string;
  /** The day the bed is free again. */
  on: string;
  reason: string;
  actorId: string;
  /** Beds this filter matches stay as they are, for example after a move within a branch. */
  keep?: Prisma.RoomWhereInput;
}

/** Ends the open allocation and cancels active reservations, leaving the room to be cleaned. */
export async function releaseAccommodation(
  tx: Prisma.TransactionClient,
  { residentId, on, reason, actorId, keep }: Release,
): Promise<void> {
  const leaving: Prisma.BedWhereInput = keep ? { NOT: { room: keep } } : {};
  const open = await tx.bedAllocation.findFirst({
    where: { residentId, endsOn: null, bed: leaving },
    include: { bed: { select: { roomId: true } } },
  });
  if (open) {
    const end = toDate(on);
    await tx.bedAllocation.update({
      where: { id: open.id },
      data: {
        // A backdated change never ends a stay before it began.
        endsOn: end < open.startsOn ? open.startsOn : end,
        endReason: reason,
        endedById: actorId,
      },
    });
    await tx.room.update({
      where: { id: open.bed.roomId },
      data: { cleaningStatus: 'NEEDS_CLEANING', version: { increment: 1 } },
    });
  }
  await tx.bedReservation.updateMany({
    where: { residentId, status: 'ACTIVE', bed: leaving },
    data: { status: 'CANCELLED', closedReason: reason, closedAt: new Date() },
  });
}
