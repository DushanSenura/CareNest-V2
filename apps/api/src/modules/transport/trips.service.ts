/**
 * Transport requests and trips: requested, approved, scheduled, assigned, under way and completed.
 * Progress is what people record; there is no vehicle tracking.
 */
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  TransportOptions,
  TransportReport,
  TransportSummary,
  TripDetail,
  FleetAvailability,
  TripEntry,
} from '@carenest/types';
import type {
  AssignTripInput,
  CompleteTripInput,
  DateRange,
  RequestTripInput,
  ScheduleTripInput,
  StartTripInput,
  TripQuery,
  AvailabilityQuery,
  BoardingInput,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { TripStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { CareAccess, named, residentName, rule } from '../care/common.js';
import { invalid } from '../hr/common.js';
import { OCCUPYING, residentScope } from '../residents/access.js';
import { lock, organizationOf, ownFacilities, ownFacility } from '../residents/facility.js';
import { fromDate, namesOf, nextReference, toDate } from '../residents/records.js';
import { localParts } from '../scheduling/time.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { FleetService } from './fleet.service.js';
import { assignmentRefusal } from './rules.js';

const include = {
  facility: { select: { id: true, name: true } },
  resident: named,
  appointment: { select: { id: true, title: true } },
  vehicle: { select: { id: true, name: true, registration: true } },
  driver: { select: { id: true, name: true } },
} satisfies Prisma.TripInclude;
type Row = Prisma.TripGetPayload<{ include: typeof include }>;

@Injectable()
export class TripsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CareAccess,
    private readonly fleet: FleetService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Says only that something changed: where and who is inside the application. */
  private async tell(actor: Principal, id: string, title: string, also: (string | null)[] = []) {
    const trip = await this.prisma.trip.findUniqueOrThrow({
      where: { id },
      select: { driver: { select: { userId: true } } },
    });
    await this.notifications.send({
      userIds: [trip.driver?.userId, ...also].filter(
        (user): user is string => !!user && user !== actor.userId,
      ),
      category: 'STAFF',
      title,
      path: 'trips',
    });
  }

  private operates(actor: Principal) {
    return (
      actor.permissions.has('transportation.read') || actor.permissions.has('transportation.manage')
    );
  }

  private residents(actor: Principal): Prisma.ResidentWhereInput {
    return { AND: [residentScope(actor), { status: { in: [...OCCUPYING] } }] };
  }

  /**
   * Transport staff see every trip of their place. Someone who may only ask for transport sees
   * what they asked for and trips for residents they look after.
   */
  scope(actor: Principal): Prisma.TripWhereInput {
    const { facilityId, branchId } = actor.scope;
    return {
      AND: [
        { organizationId: organizationOf(actor), ...(facilityId ? { facilityId } : {}) },
        branchId ? { OR: [{ residentId: null }, { resident: { branchId } }] } : {},
        this.operates(actor)
          ? {}
          : { OR: [{ requestedById: actor.userId }, { resident: residentScope(actor) }] },
      ],
    };
  }

  private async waitingAppointments(actor: Principal) {
    const places = await ownFacilities(this.prisma, actor);
    const rows = await this.prisma.appointment.findMany({
      where: {
        facilityId: { in: places.map((row) => row.id) },
        status: 'SCHEDULED',
        transportRequired: true,
        endsAt: { gte: new Date() },
        trips: { none: { status: { not: 'CANCELLED' } } },
        OR: [{ residentId: null }, { resident: residentScope(actor) }],
      },
      include: { resident: named, facility: { select: { timezone: true } } },
      orderBy: { startsAt: 'asc' },
      take: 200,
    });
    return rows.map((row) => {
      const start = localParts(row.startsAt, row.facility.timezone);
      return {
        id: row.id,
        title: row.title,
        facilityId: row.facilityId,
        resident: row.resident ? residentName(row.resident) : null,
        date: start.date,
        time: start.time,
        location: row.location,
        note: row.transportNote,
      };
    });
  }

  async options(actor: Principal): Promise<TransportOptions> {
    const facilities = await ownFacilities(this.prisma, actor);
    const requests =
      actor.permissions.has('transportation.request') ||
      actor.permissions.has('transportation.manage');
    const operates = this.operates(actor);
    const residents = await this.prisma.resident.findMany({
      where: this.residents(actor),
      select: { ...named.select, facilityId: true },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      take: 1000,
    });
    return {
      facilities: facilities.map(({ id, name }) => ({ id, name })),
      residents: residents.map((row) => ({ ...residentName(row), facilityId: row.facilityId })),
      appointments: requests ? await this.waitingAppointments(actor) : [],
      vehicles: operates ? await this.fleet.vehicles(actor) : [],
      drivers: operates ? await this.fleet.drivers(actor) : [],
    };
  }

  private async present(rows: Row[]): Promise<TripEntry[]> {
    const names = await namesOf(
      this.prisma,
      rows.map((row) => row.requestedById),
    );
    return rows.map((row) => ({
      id: row.id,
      reference: row.reference,
      facility: row.facility,
      resident: row.resident ? residentName(row.resident) : null,
      appointment: row.appointment,
      purpose: row.purpose,
      pickup: row.pickup,
      destination: row.destination,
      tripDate: fromDate(row.tripDate),
      departTime: row.departTime,
      returnTime: row.returnTime,
      passengers: row.passengers,
      wheelchairRequired: row.wheelchairRequired,
      status: row.status,
      vehicle: row.vehicle
        ? { id: row.vehicle.id, name: `${row.vehicle.name} (${row.vehicle.registration})` }
        : null,
      driver: row.driver,
      notes: row.notes,
      outcome: row.outcome,
      odometerStart: row.odometerStart,
      odometerEnd: row.odometerEnd,
      requestedBy: names(row.requestedById),
      version: row.version,
    }));
  }

  async list(actor: Principal, query: TripQuery) {
    const today = toDate(await this.access.todayFor(actor));
    const where: Prisma.TripWhereInput = {
      AND: [
        this.scope(actor),
        { status: query.status, residentId: query.residentId },
        query.when === 'today' ? { OR: [{ tripDate: today }, { status: 'IN_PROGRESS' }] } : {},
        query.when === 'upcoming' ? { tripDate: { gte: today } } : {},
        query.when === 'past' ? { tripDate: { lt: today } } : {},
        query.search
          ? {
              OR: [
                { reference: contains(query.search) },
                { destination: contains(query.search) },
                { purpose: contains(query.search) },
              ],
            }
          : {},
      ],
    };
    const direction = query.when === 'upcoming' || query.when === 'today' ? 'asc' : 'desc';
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.trip.findMany({
        where,
        include,
        orderBy: [{ tripDate: direction }, { departTime: direction }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.trip.count({ where }),
    ]);
    return new Page(await this.present(rows), total, query);
  }

  /** Which vehicles and drivers of the caller's facilities are free for a span of one day. */
  async availability(actor: Principal, query: AvailabilityQuery): Promise<FleetAvailability> {
    const [vehicles, drivers] = await Promise.all([
      this.fleet.vehicles(actor),
      this.fleet.drivers(actor),
    ]);
    const out = await this.prisma.trip.findMany({
      where: {
        facilityId: { in: (await ownFacilities(this.prisma, actor)).map((row) => row.id) },
        tripDate: toDate(query.date),
        status: { in: ['ASSIGNED', 'IN_PROGRESS'] },
        departTime: { lt: query.to },
        returnTime: { gt: query.from },
      },
      select: { vehicleId: true, driverId: true, reference: true },
    });
    const trip = { tripDate: query.date, passengers: 1, wheelchairRequired: false };
    const anyDriver = { active: true, licenceExpiresOn: query.date };
    const anyVehicle = {
      status: 'AVAILABLE',
      seats: 1,
      wheelchairSpaces: 1,
      serviceDueOn: null,
      insuranceExpiresOn: null,
      permitExpiresOn: null,
    };
    const busy = (reference?: string) => (reference ? `Out on ${reference}.` : null);
    return {
      vehicles: vehicles.map((row) => ({
        id: row.id,
        name: `${row.name} (${row.registration})`,
        unavailable:
          assignmentRefusal(trip, row, anyDriver)?.message ??
          busy(out.find((item) => item.vehicleId === row.id)?.reference),
      })),
      drivers: drivers.map((row) => ({
        id: row.id,
        name: row.name,
        unavailable:
          assignmentRefusal(trip, anyVehicle, row)?.message ??
          busy(out.find((item) => item.driverId === row.id)?.reference),
      })),
    };
  }

  /** When the resident was collected and when they were set down. */
  async boarding(actor: Principal, id: string, input: BoardingInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.find(tx, actor, id, input.version, ['IN_PROGRESS']);
      if (!row.residentId) throw rule('NO_RESIDENT', 'No resident travels on this trip.');
      const pickUp = input.stage === 'PICKED_UP';
      if (pickUp ? row.pickedUpAt : row.droppedOffAt) {
        throw rule('ALREADY_RECORDED', 'That was already recorded.');
      }
      if (!pickUp && !row.pickedUpAt) {
        throw rule('NOT_PICKED_UP', 'Record the pick-up first.');
      }
      await tx.trip.update({
        where: { id },
        data: {
          [pickUp ? 'pickedUpAt' : 'droppedOffAt']: new Date(),
          version: { increment: 1 },
        },
      });
      const note = pickUp ? 'Resident picked up.' : 'Resident dropped off.';
      await this.event(tx, actor, id, 'IN_PROGRESS', note);
      await this.fleet.record(actor, 'trip.boarding', id, row, meta, tx, { stage: input.stage });
    });
  }

  async detail(actor: Principal, id: string): Promise<TripDetail> {
    const row = await this.prisma.trip.findFirst({
      where: { AND: [{ id }, this.scope(actor)] },
      include: { ...include, events: { orderBy: { createdAt: 'asc' } } },
    });
    if (!row) throw new NotFoundException('Trip not found.');
    const [entry] = await this.present([row]);
    const names = await namesOf(
      this.prisma,
      row.events.map((event) => event.userId),
    );
    return {
      ...entry!,
      pickedUpAt: row.pickedUpAt?.toISOString() ?? null,
      droppedOffAt: row.droppedOffAt?.toISOString() ?? null,
      requestedByMe: row.requestedById === actor.userId,
      events: row.events.map((event) => ({
        id: event.id,
        status: event.status,
        note: event.note,
        by: names(event.userId),
        at: event.createdAt.toISOString(),
      })),
    };
  }

  private async event(
    tx: Prisma.TransactionClient,
    actor: Principal,
    tripId: string,
    status: TripStatus,
    note: string | null,
  ) {
    await tx.tripEvent.create({ data: { tripId, status, note, userId: actor.userId } });
  }

  async request(actor: Principal, input: RequestTripInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const place = await ownFacility(tx, actor, input.facilityId);
      if (input.tripDate < place.today) throw invalid('tripDate', 'Choose today or later.');
      let residentId = input.residentId ?? null;
      if (input.appointmentId) {
        await lock(tx, `transport.appointment.${input.appointmentId}`);
        const appointment = await tx.appointment.findFirst({
          where: {
            id: input.appointmentId,
            facilityId: place.id,
            status: 'SCHEDULED',
            transportRequired: true,
            OR: [{ residentId: null }, { resident: residentScope(actor) }],
          },
        });
        if (!appointment) {
          throw invalid('appointmentId', 'Choose an appointment that asked for transport.');
        }
        if (
          await tx.trip.count({
            where: { appointmentId: appointment.id, status: { not: 'CANCELLED' } },
          })
        ) {
          throw rule('ALREADY_ARRANGED', 'Transport is already requested for that appointment.');
        }
        if (residentId && residentId !== appointment.residentId) {
          throw invalid('residentId', 'The appointment is for someone else.');
        }
        residentId = appointment.residentId;
      }
      if (residentId) {
        const found = await tx.resident.count({
          where: { AND: [{ id: residentId, facilityId: place.id }, this.residents(actor)] },
        });
        if (!found) throw invalid('residentId', 'Choose a current resident of this facility.');
      }
      const row = await tx.trip.create({
        data: {
          ...input,
          residentId,
          appointmentId: input.appointmentId ?? null,
          organizationId: place.organizationId,
          facilityId: place.id,
          reference: await nextReference(tx, place.organizationId, 'TRP'),
          tripDate: toDate(input.tripDate),
          requestedById: actor.userId,
        },
      });
      await this.event(tx, actor, row.id, 'REQUESTED', null);
      await this.fleet.record(actor, 'trip.requested', row.id, row, meta, tx);
      return { id: row.id, reference: row.reference };
    });
  }

  /** A trip in reach, locked, at the version the caller saw and in one of the allowed states. */
  private async find(
    tx: Prisma.TransactionClient,
    actor: Principal,
    id: string,
    version: number,
    allowed: TripStatus[],
  ) {
    const where = { AND: [{ id }, this.scope(actor)] };
    if (!(await tx.trip.findFirst({ where }))) throw new NotFoundException('Trip not found.');
    await lock(tx, `trip.${id}`);
    const row = await tx.trip.findFirstOrThrow({ where });
    if (row.version !== version) throw new ConflictException(versionConflict());
    if (!allowed.includes(row.status)) {
      throw rule('INVALID_STATE', 'That is not possible at this stage of the trip.');
    }
    return row;
  }

  private async move(
    tx: Prisma.TransactionClient,
    actor: Principal,
    row: { id: string; organizationId: string; facilityId: string },
    status: TripStatus,
    data: Prisma.TripUncheckedUpdateInput,
    note: string | null,
    meta: RequestMeta,
  ) {
    await tx.trip.update({
      where: { id: row.id },
      data: { ...data, status, version: { increment: 1 } },
    });
    await this.event(tx, actor, row.id, status, note);
    await this.fleet.record(actor, 'trip.updated', row.id, row, meta, tx, { status });
  }

  async approve(actor: Principal, id: string, version: number, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.find(tx, actor, id, version, ['REQUESTED']);
      await this.move(tx, actor, row, 'APPROVED', {}, null, meta);
    });
  }

  /** Confirms when and where. Changing it releases any vehicle and driver already assigned. */
  async schedule(
    actor: Principal,
    id: string,
    { version, ...input }: ScheduleTripInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.find(tx, actor, id, version, ['APPROVED', 'SCHEDULED', 'ASSIGNED']);
      const { today } = await ownFacility(tx, actor, row.facilityId);
      if (input.tripDate < today) throw invalid('tripDate', 'Choose today or later.');
      await this.move(
        tx,
        actor,
        row,
        'SCHEDULED',
        { ...input, tripDate: toDate(input.tripDate), vehicleId: null, driverId: null },
        `${input.tripDate} ${input.departTime} to ${input.returnTime}`,
        meta,
      );
    });
  }

  async assign(actor: Principal, id: string, input: AssignTripInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.find(tx, actor, id, input.version, ['SCHEDULED', 'ASSIGNED']);
      await lock(tx, `vehicle.${input.vehicleId}`);
      await lock(tx, `driver.${input.driverId}`);
      const { row: vehicle } = await this.fleet.vehicle(tx, actor, input.vehicleId);
      const driver = await tx.driver.findFirst({
        where: { id: input.driverId, facilityId: row.facilityId },
      });
      if (vehicle.facilityId !== row.facilityId) {
        throw invalid('vehicleId', 'Choose a vehicle of this facility.');
      }
      if (!driver) throw invalid('driverId', 'Choose a driver of this facility.');
      const date = (value: Date | null) => (value ? fromDate(value) : null);
      const refusal = assignmentRefusal(
        {
          tripDate: fromDate(row.tripDate),
          passengers: row.passengers,
          wheelchairRequired: row.wheelchairRequired,
        },
        {
          status: vehicle.status,
          seats: vehicle.seats,
          wheelchairSpaces: vehicle.wheelchairSpaces,
          serviceDueOn: date(vehicle.serviceDueOn),
          insuranceExpiresOn: date(vehicle.insuranceExpiresOn),
          permitExpiresOn: date(vehicle.permitExpiresOn),
        },
        { active: driver.active, licenceExpiresOn: fromDate(driver.licenceExpiresOn) },
      );
      if (refusal) throw rule(refusal.code, refusal.message);
      const overlapping = await tx.trip.findMany({
        where: {
          id: { not: id },
          tripDate: row.tripDate,
          status: { in: ['ASSIGNED', 'IN_PROGRESS'] },
          departTime: { lt: row.returnTime },
          returnTime: { gt: row.departTime },
          OR: [{ vehicleId: vehicle.id }, { driverId: driver.id }],
        },
      });
      if (overlapping.some((trip) => trip.vehicleId === vehicle.id)) {
        throw rule('VEHICLE_BUSY', 'That vehicle is already out at that time.');
      }
      if (overlapping.length > 0) {
        throw rule('DRIVER_BUSY', 'That driver is already out at that time.');
      }
      await this.move(
        tx,
        actor,
        row,
        'ASSIGNED',
        { vehicleId: vehicle.id, driverId: driver.id },
        `${vehicle.registration}, ${driver.name}`,
        meta,
      );
    });
    await this.tell(actor, id, 'You have been assigned to a trip');
  }

  async start(actor: Principal, id: string, input: StartTripInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.find(tx, actor, id, input.version, ['ASSIGNED']);
      const { today } = await ownFacility(tx, actor, row.facilityId);
      if (fromDate(row.tripDate) !== today) {
        throw rule('WRONG_DAY', 'That trip is booked for another day.');
      }
      const vehicle = await tx.vehicle.findUniqueOrThrow({ where: { id: row.vehicleId! } });
      const driver = await tx.driver.findUniqueOrThrow({ where: { id: row.driverId! } });
      if (vehicle.status !== 'AVAILABLE' || !driver.active) {
        throw rule('REASSIGN', 'The vehicle or driver is no longer available. Assign again.');
      }
      if (
        await tx.trip.count({
          where: {
            id: { not: id },
            status: 'IN_PROGRESS',
            OR: [{ vehicleId: vehicle.id }, { driverId: driver.id }],
          },
        })
      ) {
        throw rule('STILL_OUT', 'The vehicle or driver has not returned from another trip.');
      }
      await this.move(
        tx,
        actor,
        row,
        'IN_PROGRESS',
        { odometerStart: input.odometerStart ?? null },
        null,
        meta,
      );
    });
  }

  async complete(actor: Principal, id: string, input: CompleteTripInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.find(tx, actor, id, input.version, ['IN_PROGRESS']);
      const { odometerEnd } = input;
      if (
        typeof odometerEnd === 'number' &&
        row.odometerStart !== null &&
        odometerEnd < row.odometerStart
      ) {
        throw invalid('odometerEnd', 'This is lower than the reading at the start.');
      }
      await this.move(
        tx,
        actor,
        row,
        'COMPLETED',
        { odometerEnd: odometerEnd ?? null, outcome: input.outcome },
        input.outcome,
        meta,
      );
    });
  }

  /** The requester may withdraw a request nobody has acted on; transport staff may cancel. */
  async cancel(actor: Principal, id: string, version: number, reason: string, meta: RequestMeta) {
    const requester = await this.prisma.$transaction(async (tx) => {
      const manages = actor.permissions.has('transportation.manage');
      const row = await this.find(
        tx,
        actor,
        id,
        version,
        manages ? ['REQUESTED', 'APPROVED', 'SCHEDULED', 'ASSIGNED'] : ['REQUESTED'],
      );
      if (!manages && row.requestedById !== actor.userId) {
        throw new NotFoundException('Trip not found.');
      }
      await this.move(tx, actor, row, 'CANCELLED', { outcome: reason }, reason, meta);
      return row.requestedById;
    });
    await this.tell(actor, id, 'A trip was cancelled', [requester]);
  }

  async summary(actor: Principal): Promise<TransportSummary> {
    const places = await ownFacilities(this.prisma, actor);
    const ids = places.map((row) => row.id);
    const [tripsToday, requestsWaiting] = await this.prisma.$transaction([
      this.prisma.trip.count({
        where: {
          AND: [
            this.scope(actor),
            { status: { not: 'CANCELLED' } },
            { OR: places.map((row) => ({ facilityId: row.id, tripDate: toDate(row.today) })) },
          ],
        },
      }),
      this.prisma.trip.count({
        where: { AND: [this.scope(actor), { status: 'REQUESTED', facilityId: { in: ids } }] },
      }),
    ]);
    if (!this.operates(actor)) {
      return {
        tripsToday,
        requestsWaiting,
        vehiclesAvailable: null,
        driversActive: null,
        appointmentsNeedingTransport: null,
        vehicleAlerts: null,
      };
    }
    const vehicles = await this.fleet.vehicles(actor);
    const drivers = await this.fleet.drivers(actor);
    return {
      tripsToday,
      requestsWaiting,
      vehiclesAvailable: vehicles.filter((row) => row.status === 'AVAILABLE').length,
      driversActive: drivers.filter((row) => row.active && row.licence !== 'EXPIRED').length,
      appointmentsNeedingTransport: (await this.waitingAppointments(actor)).length,
      vehicleAlerts: vehicles.reduce((sum, row) => sum + row.alerts.length, 0),
    };
  }

  async report(actor: Principal, range: DateRange): Promise<TransportReport> {
    const ids = (await ownFacilities(this.prisma, actor)).map((row) => row.id);
    const dates = { gte: toDate(range.from), lte: toDate(range.to) };
    const [trips, logs] = await this.prisma.$transaction([
      this.prisma.trip.findMany({
        where: { facilityId: { in: ids }, tripDate: dates },
        select: { status: true, odometerStart: true, odometerEnd: true },
      }),
      this.prisma.vehicleLog.findMany({
        where: { vehicle: { facilityId: { in: ids } }, loggedOn: dates },
        select: { litres: true, cost: true },
      }),
    ]);
    const total = (values: (Prisma.Decimal | null)[]) =>
      values
        .reduce<Prisma.Decimal>((sum, value) => sum.add(value ?? 0), new Prisma.Decimal(0))
        .toFixed(2);
    return {
      ...range,
      trips: [...new Set(trips.map((row) => row.status))].sort().map((status) => ({
        status,
        count: trips.filter((row) => row.status === status).length,
      })),
      // Only trips with both readings count towards distance.
      distance: trips.reduce(
        (sum, row) =>
          row.odometerStart !== null && row.odometerEnd !== null
            ? sum + row.odometerEnd - row.odometerStart
            : sum,
        0,
      ),
      litres: total(logs.map((row) => row.litres)),
      cost: total(logs.map((row) => row.cost)),
    };
  }
}
