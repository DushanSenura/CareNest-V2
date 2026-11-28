/** Occupancy figures, the availability calendar and the report export. */
import { Injectable, NotFoundException } from '@nestjs/common';
import type { AuditExport, OccupancyCalendar, OccupancyReport } from '@carenest/types';
import type { CalendarQuery, OccupancyQuery } from '@carenest/validation';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { csvCell } from '../audit-logs/audit-query.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { placeFilter } from '../residents/access.js';
import { fromDate, toDate } from '../residents/records.js';
import { lastMonths } from '../platform/platform.service.js';
import { addDays, bedStatus, reservationCovers, stayCovers, todayIn, totalsOf } from './state.js';
import { residentIdsIn, residentNames, roomInclude, toRoom } from './views.js';

const MONTHS = 6;

@Injectable()
export class OccupancyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async report(actor: Principal, query: OccupancyQuery): Promise<OccupancyReport> {
    const facilities = await this.facilities(actor, query.facilityId);
    const rooms = await this.prisma.room.findMany({
      where: {
        AND: [placeFilter(actor), { facilityId: { in: facilities.map((f) => f.id) } }],
      },
      include: roomInclude,
    });
    const stays = await this.prisma.bedAllocation.findMany({
      where: { bed: { roomId: { in: rooms.map((room) => room.id) } } },
      select: {
        startsOn: true,
        endsOn: true,
        bed: { select: { room: { select: { facilityId: true } } } },
      },
    });
    return {
      generatedAt: new Date().toISOString(),
      facilities: facilities.map((facility) => {
        const today = todayIn(facility.timezone);
        const own = rooms
          .filter((room) => room.facilityId === facility.id)
          // Counts only: nobody is named here.
          .map((room) => ({ ...toRoom(room, today, () => null), typeName: room.roomType?.name }));
        const statuses = (items: typeof own) =>
          items.flatMap((room) => room.beds.map((bed) => bed.status));
        const types = [...new Set(own.map((room) => room.typeName ?? 'No category'))].sort();
        const history = stays
          .filter((stay) => stay.bed.room.facilityId === facility.id)
          .map((stay) => ({
            startsOn: fromDate(stay.startsOn),
            endsOn: stay.endsOn && fromDate(stay.endsOn),
          }));
        return {
          id: facility.id,
          name: facility.name,
          totals: totalsOf(statuses(own)),
          byType: types.map((type) => ({
            type,
            totals: totalsOf(
              statuses(own.filter((room) => (room.typeName ?? 'No category') === type)),
            ),
          })),
          roomsToClean: own.filter((room) => room.cleaningStatus !== 'CLEAN').length,
          monthly: lastMonths(MONTHS).map((month) => {
            const [year, number] = month.split('-').map(Number) as [number, number];
            const lastDay = new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
            const day = lastDay < today ? lastDay : today;
            return { month, occupied: history.filter((stay) => stayCovers(stay, day)).length };
          }),
        };
      }),
    };
  }

  async export(actor: Principal, query: OccupancyQuery, meta: RequestMeta): Promise<AuditExport> {
    const report = await this.report(actor, query);
    const header = [
      'Facility',
      'Category',
      'Beds',
      'Occupied',
      'Reserved',
      'Available',
      'Unavailable',
      'Maintenance',
    ];
    const rows = report.facilities.flatMap((facility) =>
      [{ type: 'All', totals: facility.totals }, ...facility.byType].map(({ type, totals }) => [
        facility.name,
        type,
        totals.beds,
        totals.occupied,
        totals.reserved,
        totals.available,
        totals.unavailable,
        totals.maintenance,
      ]),
    );
    await this.audit.record(
      {
        category: 'ORGANIZATION',
        action: 'occupancy.exported',
        resourceType: 'report',
        organizationId: actor.scope.organizationId,
        facilityId: query.facilityId ?? actor.scope.facilityId,
        ...this.audit.actor(actor),
        metadata: { rows: rows.length },
      },
      meta,
    );
    return {
      filename: `occupancy-${report.generatedAt.slice(0, 10)}.csv`,
      csv: [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n'),
      rows: rows.length,
      truncated: false,
    };
  }

  /** Each bed day by day. Past days show who stayed; condition applies from today. */
  async calendar(actor: Principal, query: CalendarQuery): Promise<OccupancyCalendar> {
    const [facility] = await this.facilities(actor, query.facilityId);
    if (!facility) throw new NotFoundException('Facility not found.');
    const days = Array.from({ length: query.days }, (_, index) => addDays(query.from, index));
    const first = toDate(days[0]!);
    const last = toDate(days.at(-1)!);
    const rooms = await this.prisma.room.findMany({
      where: { AND: [placeFilter(actor), { facilityId: facility.id }] },
      include: {
        beds: {
          where: { archivedAt: null },
          include: {
            allocations: {
              where: { startsOn: { lte: last }, OR: [{ endsOn: null }, { endsOn: { gt: first } }] },
            },
            reservations: {
              where: { status: 'ACTIVE', startsOn: { lte: last }, endsOn: { gte: first } },
            },
          },
          orderBy: { label: 'asc' },
        },
      },
      orderBy: { number: 'asc' },
    });
    const nameOf = await residentNames(this.prisma, actor, residentIdsIn(rooms as never));
    const today = todayIn(facility.timezone);
    return {
      facility: { id: facility.id, name: facility.name },
      days,
      beds: rooms.flatMap((room) =>
        room.beds.map((bed) => ({
          id: bed.id,
          room: room.number,
          bed: bed.label,
          cells: days.map((day) => {
            const stay = bed.allocations.find((item) =>
              stayCovers(
                {
                  startsOn: fromDate(item.startsOn),
                  endsOn: item.endsOn && fromDate(item.endsOn),
                },
                day,
              ),
            );
            const held = bed.reservations.find((item) =>
              reservationCovers(
                { startsOn: fromDate(item.startsOn), endsOn: fromDate(item.endsOn) },
                day,
              ),
            );
            const current = day >= today;
            const status = bedStatus({
              occupied: !!stay,
              condition: current ? bed.condition : 'IN_SERVICE',
              roomInService: current ? room.inService : true,
              reserved: current && !!held,
            });
            const person = stay ?? (status === 'RESERVED' ? held : undefined);
            return {
              status,
              resident: person ? (nameOf(person.residentId)?.name ?? null) : null,
            };
          }),
        })),
      ),
    };
  }

  private async facilities(actor: Principal, facilityId?: string) {
    const { organizationId, facilityId: own } = actor.scope;
    const rows =
      organizationId && (!own || !facilityId || own === facilityId)
        ? await this.prisma.facility.findMany({
            where: {
              organizationId,
              ...((own ?? facilityId) ? { id: own ?? facilityId } : {}),
            },
            orderBy: { name: 'asc' },
          })
        : [];
    if (facilityId && rows.length === 0) throw new NotFoundException('Facility not found.');
    return rows;
  }
}
