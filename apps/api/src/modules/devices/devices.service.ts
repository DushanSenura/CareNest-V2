/**
 * Health devices. A reading is what a device reported, kept apart from clinical observations: it
 * is never presented as measured by staff, and consumer devices are not medical instruments.
 */
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type {
  DeviceDetail,
  DeviceEntry,
  DeviceKey,
  DeviceOptions,
  ReadingsAccepted,
} from '@carenest/types';
import type {
  DeviceReadingsInput,
  PaginationQuery,
  RegisterDeviceInput,
} from '@carenest/validation';
import { contains, Page, pageArgs, versionConflict } from '../../common/pagination.js';
import { randomToken, sha256 } from '../../common/security/crypto.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { MeasurementType, ReadingQuality } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { FeatureService } from '../features/feature.service.js';
import { CareAccess, named, residentName, rule } from '../care/common.js';
import { FamilyAccess } from '../family/access.js';
import { invalid } from '../hr/common.js';
import { isOccupying, OCCUPYING, residentScope, resolvePlace } from '../residents/access.js';
import { lock, organizationOf, ownFacilities } from '../residents/facility.js';
import { namesOf } from '../residents/records.js';

const SILENT_MS = 86_400_000;
const FUTURE_MS = 300_000;

/** Values outside these are physically doubtful. This is not a clinical alert limit. */
const PLAUSIBLE: Record<MeasurementType, [number, number]> = {
  HEART_RATE: [30, 220],
  OXYGEN_SATURATION: [70, 100],
  STEPS: [0, 100_000],
  ACTIVITY_MINUTES: [0, 1440],
  SLEEP_MINUTES: [0, 1440],
};

export function qualityOf(
  type: MeasurementType,
  value: number,
  measuredAt: Date,
  now = Date.now(),
): ReadingQuality {
  const [low, high] = PLAUSIBLE[type];
  if (value < low || value > high) return 'OUT_OF_RANGE';
  return now - measuredAt.getTime() > SILENT_MS ? 'DELAYED' : 'PLAUSIBLE';
}

const include = {
  resident: { select: named.select },
} satisfies Prisma.HealthDeviceInclude;
type Row = Prisma.HealthDeviceGetPayload<{ include: typeof include }>;

const newKey = () => `cnd_${randomToken(32)}`;

@Injectable()
export class DevicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CareAccess,
    private readonly consents: FamilyAccess,
    private readonly features: FeatureService,
  ) {}

  /** Devices of the caller's facility; one assigned to a resident only if that resident is too. */
  private scope(actor: Principal): Prisma.HealthDeviceWhereInput {
    const { organizationId, facilityId, branchId } = actor.scope;
    if (!organizationId) return { id: { in: [] } };
    return {
      organizationId,
      facilityId: facilityId ?? undefined,
      OR: [...(branchId ? [] : [{ residentId: null }]), { resident: residentScope(actor) }],
    };
  }

  private async entries(rows: Row[]): Promise<DeviceEntry[]> {
    const [facilities, consented] = await Promise.all([
      this.prisma.facility.findMany({
        where: { id: { in: rows.map((row) => row.facilityId) } },
        select: { id: true, name: true },
      }),
      this.consents.consents(
        rows.flatMap((row) => (row.residentId ? [row.residentId] : [])),
        'HEALTH_DEVICES',
      ),
    ]);
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      model: row.model,
      serialNumber: row.serialNumber,
      status: row.status,
      facility: facilities.find((f) => f.id === row.facilityId)!,
      resident: row.resident ? residentName(row.resident) : null,
      batteryPercent: row.batteryPercent,
      lastSeenAt: row.lastSeenAt?.toISOString() ?? null,
      silent:
        row.status === 'ACTIVE' &&
        !!row.residentId &&
        (!row.lastSeenAt || Date.now() - row.lastSeenAt.getTime() > SILENT_MS),
      consented: !!row.residentId && consented.has(row.residentId),
      version: row.version,
    }));
  }

  async options(actor: Principal): Promise<DeviceOptions> {
    const residents = await this.prisma.resident.findMany({
      where: { AND: [residentScope(actor), { status: { in: [...OCCUPYING] } }] },
      select: { ...named.select, facilityId: true },
      orderBy: { lastName: 'asc' },
      take: 1000,
    });
    const consented = await this.consents.consents(
      residents.map((r) => r.id),
      'HEALTH_DEVICES',
    );
    return {
      facilities: (await ownFacilities(this.prisma, actor)).map(({ id, name }) => ({ id, name })),
      residents: residents.map((r) => ({
        ...residentName(r),
        facilityId: r.facilityId,
        consent: consented.has(r.id),
      })),
    };
  }

  async list(actor: Principal, query: PaginationQuery) {
    const where: Prisma.HealthDeviceWhereInput = {
      AND: [
        this.scope(actor),
        query.search
          ? {
              OR: [{ name: contains(query.search) }, { serialNumber: contains(query.search) }],
            }
          : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.healthDevice.findMany({
        where,
        include,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.healthDevice.count({ where }),
    ]);
    return new Page(await this.entries(rows), total, query);
  }

  private record(
    actor: Principal,
    action: string,
    id: string,
    place: { organizationId: string; facilityId: string },
    meta: RequestMeta,
    tx?: Prisma.TransactionClient,
  ) {
    return this.access.record(
      actor,
      action,
      'health_device',
      id,
      place,
      meta,
      tx,
      undefined,
      'CLINICAL',
    );
  }

  async detail(actor: Principal, id: string, meta: RequestMeta): Promise<DeviceDetail> {
    const row = await this.prisma.healthDevice.findFirst({
      where: { AND: [{ id }, this.scope(actor)] },
      include: { ...include, events: { orderBy: { createdAt: 'desc' }, take: 50 } },
    });
    if (!row) throw new NotFoundException('Device not found.');
    // Readings of an earlier wearer stay visible only to those who may see that person.
    const readings = await this.prisma.deviceReading.findMany({
      where: {
        deviceId: id,
        residentId: {
          in: (
            await this.prisma.resident.findMany({
              where: residentScope(actor),
              select: { id: true },
            })
          ).map((r) => r.id),
        },
      },
      orderBy: { measuredAt: 'desc' },
      take: 100,
    });
    const names = await namesOf(
      this.prisma,
      row.events.map((event) => event.userId),
    );
    if (readings.length) await this.record(actor, 'device.readings_viewed', id, row, meta);
    const [entry] = await this.entries([row]);
    return {
      ...entry!,
      readings: readings.map((reading) => ({
        id: reading.id,
        type: reading.type,
        value: Number(reading.value),
        quality: reading.quality,
        measuredAt: reading.measuredAt.toISOString(),
        receivedAt: reading.receivedAt.toISOString(),
      })),
      history: row.events.map((event) => ({
        action: event.action,
        by: names(event.userId),
        at: event.createdAt.toISOString(),
      })),
    };
  }

  async register(
    actor: Principal,
    input: RegisterDeviceInput,
    meta: RequestMeta,
  ): Promise<DeviceKey> {
    const organizationId = organizationOf(actor);
    await resolvePlace(this.prisma, actor, input.facilityId, actor.scope.branchId);
    const key = newKey();
    const id = await this.prisma.$transaction(async (tx) => {
      await lock(tx, `device.${organizationId}.${input.serialNumber}`);
      if (
        await tx.healthDevice.findFirst({
          where: { organizationId, serialNumber: input.serialNumber },
        })
      ) {
        throw rule('SERIAL_IN_USE', 'A device with that serial number is registered.');
      }
      const row = await tx.healthDevice.create({
        data: {
          ...input,
          organizationId,
          keyHash: sha256(key),
          events: { create: { action: 'Registered', userId: actor.userId } },
        },
      });
      await this.record(actor, 'device.registered', row.id, row, meta, tx);
      return row.id;
    });
    return { id, key };
  }

  private async change(
    actor: Principal,
    id: string,
    version: number,
    meta: RequestMeta,
    action: string,
    label: string,
    data: (
      tx: Prisma.TransactionClient,
      row: Row,
    ) => Promise<Prisma.HealthDeviceUncheckedUpdateInput>,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const found = await tx.healthDevice.findFirst({
        where: { AND: [{ id }, this.scope(actor)] },
        include,
      });
      if (!found) throw new NotFoundException('Device not found.');
      await lock(tx, `device.${id}`);
      const changes = await data(tx, found);
      const changed = await tx.healthDevice.updateMany({
        where: { id, version },
        data: { ...changes, version: { increment: 1 } },
      });
      if (changed.count !== 1) throw new ConflictException(versionConflict());
      await tx.deviceEvent.create({
        data: {
          deviceId: id,
          action: label,
          userId: actor.userId,
          residentId:
            typeof changes.residentId === 'string' ? changes.residentId : found.residentId,
        },
      });
      await this.record(actor, action, id, found, meta, tx);
    });
  }

  assign(
    actor: Principal,
    id: string,
    residentId: string | null,
    version: number,
    meta: RequestMeta,
  ) {
    return this.change(
      actor,
      id,
      version,
      meta,
      residentId ? 'device.assigned' : 'device.unassigned',
      residentId ? 'Assigned to a resident' : 'Removed from the resident',
      async (tx, device) => {
        if (!residentId) return { residentId: null };
        const resident = await tx.resident.findFirst({
          where: { AND: [{ id: residentId }, residentScope(actor)] },
        });
        if (
          !resident ||
          resident.facilityId !== device.facilityId ||
          !isOccupying(resident.status)
        ) {
          throw invalid('residentId', 'Choose a current resident of that facility.');
        }
        if (!(await this.consents.consents([residentId], 'HEALTH_DEVICES', tx)).has(residentId)) {
          throw rule('CONSENT_REQUIRED', 'Record the resident’s consent to health devices first.');
        }
        return { residentId, lastSeenAt: null };
      },
    );
  }

  setStatus(
    actor: Principal,
    id: string,
    status: 'ACTIVE' | 'DISABLED',
    version: number,
    meta: RequestMeta,
  ) {
    return this.change(
      actor,
      id,
      version,
      meta,
      status === 'ACTIVE' ? 'device.enabled' : 'device.disabled',
      status === 'ACTIVE' ? 'Enabled' : 'Disabled',
      async () => ({ status }),
    );
  }

  /** Issues a new key; the old one stops working at once. */
  async rotate(
    actor: Principal,
    id: string,
    version: number,
    meta: RequestMeta,
  ): Promise<DeviceKey> {
    const key = newKey();
    await this.change(
      actor,
      id,
      version,
      meta,
      'device.key_replaced',
      'Key replaced',
      async () => ({
        keyHash: sha256(key),
      }),
    );
    return { id, key };
  }

  /** Readings from a device that proves itself with its key. */
  async ingest(
    authorization: string | undefined,
    input: DeviceReadingsInput,
  ): Promise<ReadingsAccepted> {
    const key = /^Bearer (cnd_[A-Za-z0-9_-]{43})$/.exec(authorization ?? '')?.[1];
    const device = key
      ? await this.prisma.healthDevice.findUnique({
          where: { keyHash: sha256(key) },
          include: { resident: true },
        })
      : null;
    if (!device) {
      throw new UnauthorizedException({
        code: 'DEVICE_UNKNOWN',
        message: 'The device key was not accepted.',
      });
    }
    const resident = device.resident;
    // Checked on every delivery, so withdrawn consent stops collection immediately.
    if (
      device.status !== 'ACTIVE' ||
      !resident ||
      !isOccupying(resident.status) ||
      (await this.features.disabled(resident)).has('devices.read') ||
      !(await this.consents.consents([resident.id], 'HEALTH_DEVICES')).has(resident.id)
    ) {
      throw new ForbiddenException({
        code: 'DEVICE_NOT_COLLECTING',
        message: 'This device is not collecting readings.',
      });
    }
    const now = Date.now();
    if (input.readings.some((r) => Date.parse(r.measuredAt) > now + FUTURE_MS)) {
      throw new BadRequestException({
        code: 'FUTURE_READING',
        message: 'A reading is dated in the future. Check the device clock.',
      });
    }
    const { count } = await this.prisma.deviceReading.createMany({
      data: input.readings.map((reading) => ({
        deviceId: device.id,
        residentId: resident.id,
        type: reading.type,
        value: reading.value,
        measuredAt: new Date(reading.measuredAt),
        quality: qualityOf(reading.type, reading.value, new Date(reading.measuredAt), now),
      })),
      skipDuplicates: true,
    });
    // Not a change a person made, so the version stays.
    await this.prisma.healthDevice.update({
      where: { id: device.id },
      data: { lastSeenAt: new Date(now), batteryPercent: input.batteryPercent },
    });
    return { accepted: count, duplicates: input.readings.length - count };
  }
}
