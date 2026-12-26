/** Vehicles, drivers, and the fuel, service and expense log. */
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { DriverEntry, VehicleEntry, VehicleLogEntry } from '@carenest/types';
import type {
  CreateDriverInput,
  CreateVehicleInput,
  UpdateDriverInput,
  UpdateVehicleInput,
  VehicleLogInput,
  VehicleFaultInput,
} from '@carenest/validation';
import { versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays } from '../accommodation/state.js';
import { CareAccess } from '../care/common.js';
import { invalid } from '../hr/common.js';
import { ownFacilities, ownFacility } from '../residents/facility.js';
import { fromDate, namesOf, toDate, nextReference } from '../residents/records.js';
import { vehicleAlerts } from './rules.js';

const facility = { select: { id: true, name: true } } as const;
const day = (value: Date | null) => (value ? fromDate(value) : null);
const optionalDate = (value: string | null | undefined) => (value ? toDate(value) : null);

@Injectable()
export class FleetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CareAccess,
  ) {}

  record(
    actor: Principal,
    action: string,
    id: string,
    place: { organizationId: string; facilityId: string },
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
    metadata?: Record<string, string | null>,
  ) {
    return this.access.record(
      actor,
      action,
      'transport',
      id,
      place,
      meta,
      tx,
      metadata,
      'TRANSPORT',
    );
  }

  async vehicles(actor: Principal): Promise<VehicleEntry[]> {
    const places = await ownFacilities(this.prisma, actor);
    const rows = await this.prisma.vehicle.findMany({
      where: { facilityId: { in: places.map((row) => row.id) } },
      include: {
        facility,
        faults: {
          where: { status: { in: ['OPEN', 'ACCEPTED'] } },
          select: { reference: true, title: true, status: true },
          orderBy: { createdAt: 'desc' },
        },
      },
      orderBy: [{ status: 'asc' }, { name: 'asc' }],
    });
    return rows.map((row) => {
      const today = places.find((place) => place.id === row.facilityId)!.today;
      const dates = {
        serviceDueOn: day(row.serviceDueOn),
        insuranceExpiresOn: day(row.insuranceExpiresOn),
        permitExpiresOn: day(row.permitExpiresOn),
      };
      return {
        id: row.id,
        facility: row.facility,
        registration: row.registration,
        name: row.name,
        seats: row.seats,
        wheelchairSpaces: row.wheelchairSpaces,
        status: row.status,
        ...dates,
        note: row.note,
        faults: row.faults,
        alerts: vehicleAlerts({ status: row.status, ...dates }, today, addDays(today, 30)),
        version: row.version,
      };
    });
  }

  private vehicleData({
    serviceDueOn,
    insuranceExpiresOn,
    permitExpiresOn,
    ...input
  }: Omit<CreateVehicleInput, 'facilityId'>) {
    return {
      ...input,
      registration: input.registration.toUpperCase(),
      serviceDueOn: optionalDate(serviceDueOn),
      insuranceExpiresOn: optionalDate(insuranceExpiresOn),
      permitExpiresOn: optionalDate(permitExpiresOn),
    };
  }

  async createVehicle(actor: Principal, input: CreateVehicleInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const { facilityId, ...fields } = input;
      const place = await ownFacility(tx, actor, facilityId);
      const row = await tx.vehicle.create({
        data: {
          ...this.vehicleData(fields),
          organizationId: place.organizationId,
          facilityId: place.id,
        },
      });
      await this.record(
        actor,
        'vehicle.added',
        row.id,
        { organizationId: place.organizationId, facilityId: place.id },
        meta,
        tx,
      );
      return { id: row.id };
    });
  }

  async vehicle(tx: Prisma.TransactionClient, actor: Principal, id: string) {
    const places = await ownFacilities(tx, actor);
    const row = await tx.vehicle.findFirst({
      where: { id, facilityId: { in: places.map((place) => place.id) } },
    });
    if (!row) throw new NotFoundException('Vehicle not found.');
    return { row, today: places.find((place) => place.id === row.facilityId)!.today };
  }

  async updateVehicle(
    actor: Principal,
    id: string,
    { version, ...input }: UpdateVehicleInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const { row } = await this.vehicle(tx, actor, id);
      if (input.status !== 'AVAILABLE') {
        const busy = await tx.trip.count({ where: { vehicleId: id, status: 'IN_PROGRESS' } });
        if (busy) throw rule409('VEHICLE_ON_TRIP', 'That vehicle is out on a trip.');
      }
      const changed = await tx.vehicle.updateMany({
        where: { id, version },
        data: { ...this.vehicleData(input), version: { increment: 1 } },
      });
      if (changed.count !== 1) throw new ConflictException(versionConflict());
      await this.record(actor, 'vehicle.updated', id, row, meta, tx, { status: input.status });
    });
  }

  /** Sends a fault to the maintenance team. Returning the vehicle to use stays a person's call. */
  async fault(actor: Principal, id: string, input: VehicleFaultInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const { row: vehicle } = await this.vehicle(tx, actor, id);
      const { takeOutOfService, title, ...fields } = input;
      if (takeOutOfService) {
        const busy = await tx.trip.count({ where: { vehicleId: id, status: 'IN_PROGRESS' } });
        if (busy) throw rule409('VEHICLE_ON_TRIP', 'That vehicle is out on a trip.');
        await tx.vehicle.update({
          where: { id },
          data: { status: 'OUT_OF_SERVICE', version: { increment: 1 } },
        });
      }
      const request = await tx.maintenanceRequest.create({
        data: {
          ...fields,
          title: `${vehicle.registration}: ${title}`.slice(0, 160),
          vehicleId: id,
          organizationId: vehicle.organizationId,
          facilityId: vehicle.facilityId,
          reference: await nextReference(tx, vehicle.organizationId, 'MR'),
          requestedById: actor.userId,
        },
      });
      await this.record(actor, 'vehicle.fault_reported', id, vehicle, meta, tx);
      return { id: request.id, reference: request.reference };
    });
  }

  async logs(actor: Principal, vehicleId?: string): Promise<VehicleLogEntry[]> {
    const places = await ownFacilities(this.prisma, actor);
    const rows = await this.prisma.vehicleLog.findMany({
      where: {
        vehicleId,
        vehicle: { facilityId: { in: places.map((row) => row.id) } },
      },
      include: { vehicle: true, trip: { select: { reference: true } } },
      orderBy: [{ loggedOn: 'desc' }, { createdAt: 'desc' }],
      take: 200,
    });
    const names = await namesOf(
      this.prisma,
      rows.map((row) => row.recordedById),
    );
    return rows.map((row) => ({
      id: row.id,
      vehicle: `${row.vehicle.name} (${row.vehicle.registration})`,
      trip: row.trip?.reference ?? null,
      kind: row.kind,
      loggedOn: fromDate(row.loggedOn),
      litres: row.litres?.toFixed(2) ?? null,
      cost: row.cost?.toFixed(2) ?? null,
      odometer: row.odometer,
      note: row.note,
      by: names(row.recordedById),
    }));
  }

  async log(actor: Principal, vehicleId: string, input: VehicleLogInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const { row: vehicle, today } = await this.vehicle(tx, actor, vehicleId);
      if (input.loggedOn > today) throw invalid('loggedOn', 'Choose today or earlier.');
      if (input.tripId) {
        const trip = await tx.trip.count({ where: { id: input.tripId, vehicleId } });
        if (!trip) throw invalid('tripId', 'Choose a trip made by this vehicle.');
      }
      const row = await tx.vehicleLog.create({
        data: {
          ...input,
          litres: input.kind === 'FUEL' ? input.litres : null,
          vehicleId,
          loggedOn: toDate(input.loggedOn),
          recordedById: actor.userId,
        },
      });
      await this.record(actor, 'vehicle.logged', row.id, vehicle, meta, tx, { kind: input.kind });
      return { id: row.id };
    });
  }

  async drivers(actor: Principal): Promise<DriverEntry[]> {
    const places = await ownFacilities(this.prisma, actor);
    const rows = await this.prisma.driver.findMany({
      where: { facilityId: { in: places.map((row) => row.id) } },
      include: { facility },
      orderBy: [{ active: 'desc' }, { name: 'asc' }],
    });
    return rows.map((row) => {
      const today = places.find((place) => place.id === row.facilityId)!.today;
      const expires = fromDate(row.licenceExpiresOn);
      return {
        id: row.id,
        facility: row.facility,
        name: row.name,
        userId: row.userId,
        phone: row.phone,
        licenceClass: row.licenceClass,
        licenceExpiresOn: expires,
        licence: expires < today ? 'EXPIRED' : expires <= addDays(today, 30) ? 'EXPIRING' : 'OK',
        qualifications: row.qualifications,
        active: row.active,
        version: row.version,
      };
    });
  }

  private async assertAccount(
    tx: Prisma.TransactionClient,
    organizationId: string,
    userId: string | null | undefined,
  ) {
    if (!userId) return;
    const found = await tx.userRole.count({ where: { userId, organizationId } });
    if (!found) throw invalid('userId', 'Choose someone in this organization.');
  }

  async createDriver(actor: Principal, input: CreateDriverInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const place = await ownFacility(tx, actor, input.facilityId);
      await this.assertAccount(tx, place.organizationId, input.userId);
      const row = await tx.driver.create({
        data: {
          ...input,
          organizationId: place.organizationId,
          licenceExpiresOn: toDate(input.licenceExpiresOn),
        },
      });
      await this.record(
        actor,
        'driver.added',
        row.id,
        { organizationId: place.organizationId, facilityId: place.id },
        meta,
        tx,
      );
      return { id: row.id };
    });
  }

  async updateDriver(
    actor: Principal,
    id: string,
    { version, ...input }: UpdateDriverInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const places = await ownFacilities(tx, actor);
      const row = await tx.driver.findFirst({
        where: { id, facilityId: { in: places.map((place) => place.id) } },
      });
      if (!row) throw new NotFoundException('Driver not found.');
      await this.assertAccount(tx, row.organizationId, input.userId);
      const changed = await tx.driver.updateMany({
        where: { id, version },
        data: {
          ...input,
          licenceExpiresOn: toDate(input.licenceExpiresOn),
          version: { increment: 1 },
        },
      });
      if (changed.count !== 1) throw new ConflictException(versionConflict());
      await this.record(actor, 'driver.updated', id, row, meta, tx);
    });
  }
}

const rule409 = (code: string, message: string) => new ConflictException({ code, message });
