/** Turns accommodation rows into responses, withholding names the caller may not know. */
import type {
  BedSummary,
  Named,
  ReservationSummary,
  RoomSummary,
  StayRecord,
} from '@carenest/types';
import type { Principal } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { residentScope } from '../residents/access.js';
import { fromDate, ref } from '../residents/records.js';
import { bedStatus, reservationCovers, stayCovers } from './state.js';

/** The open or recent records needed to describe a bed today. */
export const roomInclude = {
  roomType: { select: { id: true, name: true } },
  beds: {
    where: { archivedAt: null },
    include: {
      allocations: { where: { endsOn: null } },
      reservations: { where: { status: 'ACTIVE' }, orderBy: { startsOn: 'asc' } },
    },
    orderBy: { label: 'asc' },
  },
} satisfies Prisma.RoomInclude;

export type RoomRow = Prisma.RoomGetPayload<{ include: typeof roomInclude }>;

export type NameOf = (residentId: string) => Named | null;

/**
 * Names of residents the caller may identify. A role without resident access sees that a bed is
 * taken, not by whom.
 */
export async function residentNames(
  db: Prisma.TransactionClient,
  actor: Principal,
  ids: string[],
): Promise<NameOf> {
  const allowed =
    actor.permissions.has('residents.read') || actor.permissions.has('residents.read_directory');
  const rows =
    allowed && ids.length
      ? await db.resident.findMany({
          where: { AND: [{ id: { in: [...new Set(ids)] } }, residentScope(actor)] },
          select: { id: true, firstName: true, lastName: true },
        })
      : [];
  const names = new Map(rows.map((row) => [row.id, `${row.firstName} ${row.lastName}`]));
  return (id) => {
    const name = names.get(id);
    return name ? { id, name } : null;
  };
}

export const residentIdsIn = (rooms: RoomRow[]) =>
  rooms.flatMap((room) =>
    room.beds.flatMap((bed) => [...bed.allocations, ...bed.reservations].map((r) => r.residentId)),
  );

export function toBed(
  bed: RoomRow['beds'][number],
  roomInService: boolean,
  today: string,
  nameOf: NameOf,
): BedSummary {
  const stay = bed.allocations[0];
  const held = bed.reservations
    .map((r) => ({ ...r, startsOn: fromDate(r.startsOn), endsOn: fromDate(r.endsOn) }))
    .filter((r) => r.endsOn >= today);
  const next = held[0];
  return {
    id: bed.id,
    label: bed.label,
    status: bedStatus({
      occupied: !!stay && stayCovers({ startsOn: fromDate(stay.startsOn), endsOn: null }, today),
      condition: bed.condition,
      roomInService,
      reserved: held.some((r) => reservationCovers(r, today)),
    }),
    condition: bed.condition,
    conditionNote: bed.conditionNote,
    version: bed.version,
    occupant: stay
      ? {
          allocationId: stay.id,
          resident: nameOf(stay.residentId),
          since: fromDate(stay.startsOn),
          temporary: stay.temporary,
          expectedEndOn: stay.expectedEndOn && fromDate(stay.expectedEndOn),
        }
      : null,
    reservation: next
      ? {
          id: next.id,
          resident: nameOf(next.residentId),
          startsOn: next.startsOn,
          endsOn: next.endsOn,
        }
      : null,
  };
}

export const toRoom = (row: RoomRow, today: string, nameOf: NameOf): RoomSummary => ({
  id: row.id,
  number: row.number,
  type: ref(row.roomType),
  features: row.features,
  inService: row.inService,
  cleaningStatus: row.cleaningStatus,
  note: row.note,
  version: row.version,
  beds: row.beds.map((bed) => toBed(bed, row.inService, today, nameOf)),
});

export const bedWithRoom = {
  bed: {
    select: {
      id: true,
      label: true,
      room: { select: { number: true, facility: { select: { id: true, name: true } } } },
    },
  },
} as const;

type StayRow = Prisma.BedAllocationGetPayload<{ include: typeof bedWithRoom }>;
type ReservationRow = Prisma.BedReservationGetPayload<{ include: typeof bedWithRoom }>;

export const toStay = (row: StayRow, nameOf: NameOf): StayRecord => ({
  id: row.id,
  room: row.bed.room.number,
  bed: row.bed.label,
  facility: row.bed.room.facility.name,
  resident: nameOf(row.residentId),
  startsOn: fromDate(row.startsOn),
  endsOn: row.endsOn && fromDate(row.endsOn),
  temporary: row.temporary,
  expectedEndOn: row.expectedEndOn && fromDate(row.expectedEndOn),
  reason: row.reason,
  endReason: row.endReason,
});

export const toReservation = (
  row: ReservationRow,
  today: string,
  nameOf: NameOf,
): ReservationSummary => ({
  id: row.id,
  bedId: row.bed.id,
  room: row.bed.room.number,
  bed: row.bed.label,
  facility: row.bed.room.facility,
  resident: nameOf(row.residentId),
  startsOn: fromDate(row.startsOn),
  endsOn: fromDate(row.endsOn),
  status: row.status,
  lapsed: row.status === 'ACTIVE' && fromDate(row.endsOn) < today,
  note: row.note,
  closedReason: row.closedReason,
});
