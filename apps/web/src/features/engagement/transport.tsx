'use client';

import type {
  DriverEntry,
  TransportOptions,
  TripDetail,
  TripEntry,
  VehicleEntry,
  FleetAvailability,
  VehicleLogEntry,
} from '@carenest/types';
import { Badge, Button, EmptyState, TextField } from '@carenest/ui';
import {
  assignTripSchema,
  cancelTripSchema,
  completeTripSchema,
  createDriverSchema,
  createVehicleSchema,
  requestTripSchema,
  scheduleTripSchema,
  startTripSchema,
  TRIP_STATUSES,
  updateDriverSchema,
  updateVehicleSchema,
  VEHICLE_LOG_KINDS,
  VEHICLE_STATUSES,
  vehicleLogSchema,
  vehicleFaultSchema,
} from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { z } from 'zod';
import { ActionButton, formSchema } from '@/components/forms/actions';
import { EntityDialog, type FieldConfig } from '@/components/forms/entity-dialog';
import { Tabs } from '@/components/navigation/tabs';
import { ResourceList } from '@/components/tables/resource-list';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { choices, Facts, FilterSelect, formatDay, today } from '@/features/residents/shared';
import { useOwnFacility } from '@/features/schedule/shared';
import { getData } from '@/lib/api';
import { formatDateTime, humanise } from '@/lib/format';

export function useTransportOptions(enabled = true) {
  return useQuery({
    queryKey: ['transport', 'options'],
    enabled,
    queryFn: ({ signal }) => getData<TransportOptions>('/transport/options', signal),
  });
}

const yesNo = [
  { value: 'false', label: 'No' },
  { value: 'true', label: 'Yes' },
];
const tripShape = {
  purpose: z.string(),
  pickup: z.string(),
  destination: z.string(),
  tripDate: z.string(),
  departTime: z.string(),
  returnTime: z.string(),
  passengers: z.number().nullable(),
  wheelchairRequired: z.boolean(),
  notes: z.string(),
};
const tripFields: FieldConfig[] = [
  { name: 'purpose', label: 'Purpose' },
  { name: 'pickup', label: 'Pick up from' },
  { name: 'destination', label: 'Take to' },
  { name: 'tripDate', label: 'Date', type: 'date' },
  { name: 'departTime', label: 'Departs', type: 'time' },
  { name: 'returnTime', label: 'Expected back', type: 'time' },
  { name: 'passengers', label: 'Passengers, including escorts', type: 'number' },
  { name: 'wheelchairRequired', label: 'Wheelchair space needed', type: 'boolean', options: yesNo },
  { name: 'notes', label: 'Notes for the driver', type: 'textarea' },
];

function RequestDialog({ onClose }: { onClose: () => void }) {
  const save = useSave();
  const options = useTransportOptions();
  const own = useOwnFacility();
  if (!options.data) return null;
  const { facilities, residents, appointments } = options.data;
  const appointmentOf = (id: unknown) => appointments.find((a) => a.id === id);
  // An appointment decides the resident, so the two are never contradicted.
  const toBody = (values: Record<string, unknown>) => ({
    ...values,
    residentId: appointmentOf(values.appointmentId)?.resident?.id ?? values.residentId,
  });
  return (
    <EntityDialog
      title="Request transport"
      submitLabel="Send request"
      schema={formSchema(
        {
          ...tripShape,
          facilityId: z.string().nullable(),
          residentId: z.string().nullable(),
          appointmentId: z.string().nullable(),
        },
        requestTripSchema,
        toBody,
      )}
      fields={[
        {
          name: 'facilityId',
          label: 'Facility',
          type: 'select',
          placeholder: 'Choose a facility',
          options: facilities.map((f) => ({ value: f.id, label: f.name })),
          resets: ['residentId', 'appointmentId'],
        },
        {
          name: 'appointmentId',
          label: 'For an appointment',
          type: 'select',
          placeholder: 'Not for an appointment',
          resets: ['residentId'],
          options: (values) =>
            appointments
              .filter((a) => a.facilityId === values.facilityId)
              .map((a) => ({
                value: a.id,
                label: `${formatDay(a.date)} ${a.time} · ${a.title}${a.resident ? ` · ${a.resident.name}` : ''}`,
              })),
        },
        {
          name: 'residentId',
          label: 'Resident',
          type: 'select',
          placeholder: 'No resident',
          hidden: (values) => !!appointmentOf(values.appointmentId),
          options: (values) =>
            residents
              .filter((r) => r.facilityId === values.facilityId)
              .map((r) => ({ value: r.id, label: r.name })),
        },
        ...tripFields,
      ]}
      defaults={{
        facilityId: own ?? (facilities.length === 1 ? facilities[0]!.id : null),
        residentId: null,
        appointmentId: null,
        purpose: '',
        pickup: '',
        destination: '',
        tripDate: today(),
        departTime: '09:00',
        returnTime: '11:00',
        passengers: 1,
        wheelchairRequired: false,
        notes: '',
      }}
      onSubmit={(values) =>
        save(
          'POST',
          '/transport/trips',
          toBody(values as Record<string, unknown>),
          'Transport requested.',
        )
      }
      onClose={onClose}
    />
  );
}

export function TripsList() {
  const { can, href } = useUser();
  const [when, setWhen] = useState('upcoming');
  const [status, setStatus] = useState('');
  const [requesting, setRequesting] = useState(false);
  const requests = can('transportation.request') || can('transportation.manage');
  return (
    <>
      <ResourceList<TripEntry>
        title="Trips"
        path="transport/trips"
        searchLabel="Search by reference, purpose or destination"
        filters={{ when, status }}
        filterControls={
          <div className="flex flex-wrap gap-2">
            <FilterSelect
              label="When"
              value={when}
              onChange={setWhen}
              all="All dates"
              options={[
                { value: 'today', label: 'Today' },
                { value: 'upcoming', label: 'Today and later' },
                { value: 'past', label: 'Past' },
              ]}
            />
            <FilterSelect
              label="Status"
              value={status}
              onChange={setStatus}
              all="Any status"
              options={choices(TRIP_STATUSES)}
            />
          </div>
        }
        create={
          requests ? { label: 'Request transport', onClick: () => setRequesting(true) } : undefined
        }
        renderItem={(trip) => (
          <div className="flex w-full flex-wrap items-center justify-between gap-2 text-sm">
            <div className="min-w-0">
              <Link
                href={`${href('trips')}/${trip.id}`}
                className="inline-flex min-h-11 items-center font-medium text-primary underline"
              >
                {trip.reference}: {trip.destination}
              </Link>
              <p className="text-muted-foreground">
                {formatDay(trip.tripDate)} {trip.departTime} to {trip.returnTime} · {trip.purpose}
                {trip.resident && ` · ${trip.resident.name}`}
                {trip.driver && ` · ${trip.driver.name}`} · {trip.facility.name}
              </p>
            </div>
            <span className="flex flex-wrap gap-2">
              {trip.wheelchairRequired && <Badge tone="warning">Wheelchair</Badge>}
              <State value={trip.status} />
            </span>
          </div>
        )}
      />
      {requesting && <RequestDialog onClose={() => setRequesting(false)} />}
    </>
  );
}

type Step = 'schedule' | 'assign' | 'start' | 'complete' | 'cancel';

function StepDialog({
  step,
  trip,
  onClose,
}: {
  step: Step;
  trip: TripDetail;
  onClose: () => void;
}) {
  const save = useSave();
  const options = useTransportOptions(step === 'assign');
  const base = `/transport/trips/${trip.id}`;
  const { version } = trip;
  const description = `${trip.reference}: ${trip.destination}`;
  if (step === 'schedule') {
    return (
      <EntityDialog
        title="Schedule trip"
        description={`${description}. Changing the schedule removes any assignment.`}
        submitLabel="Save schedule"
        schema={formSchema({ ...tripShape, version: z.number() }, scheduleTripSchema)}
        fields={tripFields}
        defaults={{
          purpose: trip.purpose,
          pickup: trip.pickup,
          destination: trip.destination,
          tripDate: trip.tripDate,
          departTime: trip.departTime,
          returnTime: trip.returnTime,
          passengers: trip.passengers,
          wheelchairRequired: trip.wheelchairRequired,
          notes: trip.notes ?? '',
          version,
        }}
        onSubmit={(body) => save('PUT', `${base}/schedule`, body, 'Trip scheduled.')}
        onClose={onClose}
      />
    );
  }
  if (step === 'assign') {
    if (!options.data) return null;
    const here = <T extends { facility: { id: string } }>(rows: T[]) =>
      rows.filter((row) => row.facility.id === trip.facility.id);
    return (
      <EntityDialog
        title="Assign vehicle and driver"
        description={description}
        submitLabel="Save assignment"
        schema={formSchema(
          {
            vehicleId: z.string().nullable(),
            driverId: z.string().nullable(),
            version: z.number(),
          },
          assignTripSchema,
        )}
        fields={[
          {
            name: 'vehicleId',
            label: 'Vehicle',
            type: 'select',
            placeholder: 'Choose a vehicle',
            options: here(options.data.vehicles)
              .filter((v) => v.status === 'AVAILABLE')
              .map((v) => ({
                value: v.id,
                label: `${v.name} (${v.registration}) · ${v.seats} seats, ${v.wheelchairSpaces} wheelchair`,
              })),
          },
          {
            name: 'driverId',
            label: 'Driver',
            type: 'select',
            placeholder: 'Choose a driver',
            options: here(options.data.drivers)
              .filter((d) => d.active)
              .map((d) => ({
                value: d.id,
                label: `${d.name}${d.licence === 'OK' ? '' : ` · licence ${humanise(d.licence).toLowerCase()}`}`,
              })),
          },
        ]}
        defaults={{
          vehicleId: trip.vehicle?.id ?? null,
          driverId: trip.driver?.id ?? null,
          version,
        }}
        onSubmit={(body) => save('POST', `${base}/assignment`, body, 'Trip assigned.')}
        onClose={onClose}
      />
    );
  }
  if (step === 'start') {
    return (
      <EntityDialog
        title="Start trip"
        description={description}
        submitLabel="Record departure"
        schema={formSchema(
          { odometerStart: z.number().nullable(), version: z.number() },
          startTripSchema,
        )}
        fields={[{ name: 'odometerStart', label: 'Odometer reading', type: 'number' }]}
        defaults={{ odometerStart: null, version }}
        onSubmit={(body) => save('POST', `${base}/start`, body, 'Departure recorded.')}
        onClose={onClose}
      />
    );
  }
  if (step === 'complete') {
    return (
      <EntityDialog
        title="Complete trip"
        description={description}
        submitLabel="Record return"
        schema={formSchema(
          { odometerEnd: z.number().nullable(), outcome: z.string(), version: z.number() },
          completeTripSchema,
        )}
        fields={[
          { name: 'odometerEnd', label: 'Odometer reading', type: 'number' },
          { name: 'outcome', label: 'How it went', type: 'textarea' },
        ]}
        defaults={{ odometerEnd: null, outcome: '', version }}
        onSubmit={(body) => save('POST', `${base}/completion`, body, 'Return recorded.')}
        onClose={onClose}
      />
    );
  }
  return (
    <EntityDialog
      title="Cancel trip"
      description={description}
      submitLabel="Cancel this trip"
      schema={cancelTripSchema}
      fields={[{ name: 'reason', label: 'Reason', type: 'textarea' }]}
      defaults={{ reason: '', version }}
      onSubmit={(body) => save('POST', `${base}/cancellation`, body, 'Trip cancelled.')}
      onClose={onClose}
    />
  );
}

export function TripView({ trip }: { trip: TripDetail }) {
  const { can } = useUser();
  const [step, setStep] = useState<Step | null>(null);
  const manages = can('transportation.manage');
  const open = !['COMPLETED', 'CANCELLED'].includes(trip.status);
  const cancels =
    open &&
    trip.status !== 'IN_PROGRESS' &&
    (manages ||
      (can('transportation.request') && trip.status === 'REQUESTED' && trip.requestedByMe));
  const button = (next: Step, label: string) => (
    <Button variant="secondary" onClick={() => setStep(next)}>
      {label}
    </Button>
  );
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <PageTitle title={`Trip ${trip.reference}`} description={trip.purpose} />
        <State value={trip.status} />
      </div>
      {open && (manages || cancels) && (
        <div className="flex flex-wrap gap-2">
          {manages && trip.status === 'REQUESTED' && (
            <ActionButton
              label="Approve request"
              path={`/transport/trips/${trip.id}/approval`}
              body={{ version: trip.version }}
              message="Request approved."
            />
          )}
          {manages &&
            ['APPROVED', 'SCHEDULED', 'ASSIGNED'].includes(trip.status) &&
            button('schedule', 'Set date and time')}
          {manages &&
            ['SCHEDULED', 'ASSIGNED'].includes(trip.status) &&
            button('assign', 'Assign vehicle and driver')}
          {manages && trip.status === 'ASSIGNED' && button('start', 'Start trip')}
          {manages && trip.status === 'IN_PROGRESS' && trip.resident && !trip.pickedUpAt && (
            <ActionButton
              label="Resident picked up"
              path={`/transport/trips/${trip.id}/boarding`}
              body={{ stage: 'PICKED_UP', version: trip.version }}
              message="Pick-up recorded."
            />
          )}
          {manages && trip.status === 'IN_PROGRESS' && trip.pickedUpAt && !trip.droppedOffAt && (
            <ActionButton
              label="Resident dropped off"
              path={`/transport/trips/${trip.id}/boarding`}
              body={{ stage: 'DROPPED_OFF', version: trip.version }}
              message="Drop-off recorded."
            />
          )}
          {manages && trip.status === 'IN_PROGRESS' && button('complete', 'Complete trip')}
          {cancels && button('cancel', 'Cancel trip')}
        </div>
      )}
      <Panel title="Details">
        <Facts
          items={[
            ['When', `${formatDay(trip.tripDate)} ${trip.departTime} to ${trip.returnTime}`],
            ['Facility', trip.facility.name],
            ['Pick up from', trip.pickup],
            ['Take to', trip.destination],
            ['Resident', trip.resident?.name ?? 'None'],
            ['Appointment', trip.appointment?.title ?? 'None'],
            ['Passengers', trip.passengers],
            ['Wheelchair', trip.wheelchairRequired ? 'Needed' : 'Not needed'],
            ['Vehicle', trip.vehicle?.name ?? 'Not assigned'],
            ['Driver', trip.driver?.name ?? 'Not assigned'],
            ['Picked up', trip.pickedUpAt && formatDateTime(trip.pickedUpAt)],
            ['Dropped off', trip.droppedOffAt && formatDateTime(trip.droppedOffAt)],
            ['Requested by', trip.requestedBy],
            ['Notes', trip.notes],
            ...(trip.odometerStart !== null
              ? [
                  [
                    'Odometer',
                    `${trip.odometerStart} to ${trip.odometerEnd ?? 'not yet recorded'}`,
                  ] as [string, string],
                ]
              : []),
            ...(trip.outcome ? [['Outcome', trip.outcome] as [string, string]] : []),
          ]}
        />
      </Panel>
      <Panel title="History">
        <ol aria-label="Trip history" className="divide-y text-sm">
          {trip.events.map((event) => (
            <li key={event.id} className="py-2">
              <p className="font-medium">{humanise(event.status)}</p>
              {event.note && <p>{event.note}</p>}
              <p className="text-muted-foreground">
                {event.by} · {formatDateTime(event.at)}
              </p>
            </li>
          ))}
        </ol>
      </Panel>
      {step && <StepDialog step={step} trip={trip} onClose={() => setStep(null)} />}
    </>
  );
}

const vehicleShape = {
  registration: z.string(),
  name: z.string(),
  seats: z.number().nullable(),
  wheelchairSpaces: z.number().nullable(),
  status: z.string(),
  serviceDueOn: z.string(),
  insuranceExpiresOn: z.string(),
  permitExpiresOn: z.string(),
  note: z.string(),
};

function VehicleDialog({ vehicle, onClose }: { vehicle?: VehicleEntry; onClose: () => void }) {
  const save = useSave();
  const options = useTransportOptions();
  const own = useOwnFacility();
  if (!options.data) return null;
  const { facilities } = options.data;
  const defaults = {
    registration: vehicle?.registration ?? '',
    name: vehicle?.name ?? '',
    seats: vehicle?.seats ?? 4,
    wheelchairSpaces: vehicle?.wheelchairSpaces ?? 0,
    status: vehicle?.status ?? 'AVAILABLE',
    serviceDueOn: vehicle?.serviceDueOn ?? '',
    insuranceExpiresOn: vehicle?.insuranceExpiresOn ?? '',
    permitExpiresOn: vehicle?.permitExpiresOn ?? '',
    note: vehicle?.note ?? '',
  };
  return (
    <EntityDialog
      title={vehicle ? 'Edit vehicle' : 'Add vehicle'}
      submitLabel="Save vehicle"
      schema={
        vehicle
          ? formSchema({ ...vehicleShape, version: z.number() }, updateVehicleSchema)
          : formSchema({ ...vehicleShape, facilityId: z.string().nullable() }, createVehicleSchema)
      }
      fields={[
        ...(vehicle
          ? []
          : [
              {
                name: 'facilityId',
                label: 'Facility',
                type: 'select' as const,
                placeholder: 'Choose a facility',
                options: facilities.map((f) => ({ value: f.id, label: f.name })),
              },
            ]),
        { name: 'registration', label: 'Registration number' },
        { name: 'name', label: 'Name or model' },
        { name: 'seats', label: 'Passenger seats', type: 'number' },
        { name: 'wheelchairSpaces', label: 'Wheelchair spaces', type: 'number' },
        { name: 'status', label: 'Status', type: 'select', options: choices(VEHICLE_STATUSES) },
        { name: 'serviceDueOn', label: 'Service due', type: 'date' },
        { name: 'insuranceExpiresOn', label: 'Insurance expires', type: 'date' },
        { name: 'permitExpiresOn', label: 'Permit expires', type: 'date' },
        { name: 'note', label: 'Documents and notes', type: 'textarea' },
      ]}
      defaults={
        vehicle
          ? { ...defaults, version: vehicle.version }
          : { ...defaults, facilityId: own ?? (facilities.length === 1 ? facilities[0]!.id : null) }
      }
      onSubmit={(body) =>
        save(
          vehicle ? 'PUT' : 'POST',
          vehicle ? `/transport/vehicles/${vehicle.id}` : '/transport/vehicles',
          body,
          'Vehicle saved.',
        )
      }
      onClose={onClose}
    />
  );
}

const driverShape = {
  name: z.string(),
  phone: z.string(),
  licenceClass: z.string(),
  licenceExpiresOn: z.string(),
  qualifications: z.string(),
  active: z.boolean(),
};

function DriverDialog({ driver, onClose }: { driver?: DriverEntry; onClose: () => void }) {
  const save = useSave();
  const options = useTransportOptions();
  const own = useOwnFacility();
  if (!options.data) return null;
  const { facilities } = options.data;
  const defaults = {
    name: driver?.name ?? '',
    phone: driver?.phone ?? '',
    licenceClass: driver?.licenceClass ?? '',
    licenceExpiresOn: driver?.licenceExpiresOn ?? '',
    qualifications: driver?.qualifications ?? '',
    active: driver?.active ?? true,
  };
  // The linked account is kept as it is; it is not edited here.
  const toBody = (values: Record<string, unknown>) => ({
    ...values,
    userId: driver?.userId ?? null,
  });
  return (
    <EntityDialog
      title={driver ? 'Edit driver' : 'Add driver'}
      submitLabel="Save driver"
      schema={
        driver
          ? formSchema({ ...driverShape, version: z.number() }, updateDriverSchema, toBody)
          : formSchema(
              { ...driverShape, facilityId: z.string().nullable() },
              createDriverSchema,
              toBody,
            )
      }
      fields={[
        ...(driver
          ? []
          : [
              {
                name: 'facilityId',
                label: 'Facility',
                type: 'select' as const,
                placeholder: 'Choose a facility',
                options: facilities.map((f) => ({ value: f.id, label: f.name })),
              },
            ]),
        { name: 'name', label: 'Driver’s name' },
        { name: 'phone', label: 'Phone', type: 'tel' },
        { name: 'licenceClass', label: 'Licence class' },
        { name: 'licenceExpiresOn', label: 'Licence expires', type: 'date' },
        { name: 'qualifications', label: 'Other qualifications', type: 'textarea' },
        { name: 'active', label: 'Available to drive', type: 'boolean', options: yesNo },
      ]}
      defaults={
        driver
          ? { ...defaults, version: driver.version }
          : { ...defaults, facilityId: own ?? (facilities.length === 1 ? facilities[0]!.id : null) }
      }
      onSubmit={(values) =>
        save(
          driver ? 'PUT' : 'POST',
          driver ? `/transport/drivers/${driver.id}` : '/transport/drivers',
          toBody(values as Record<string, unknown>),
          'Driver saved.',
        )
      }
      onClose={onClose}
    />
  );
}

function LogDialog({ vehicle, onClose }: { vehicle: VehicleEntry; onClose: () => void }) {
  const save = useSave();
  return (
    <EntityDialog
      title="Record fuel, service or expense"
      description={`${vehicle.name} (${vehicle.registration}). Entries cannot be changed.`}
      submitLabel="Save entry"
      schema={formSchema(
        {
          kind: z.string(),
          loggedOn: z.string(),
          litres: z.number().nullable(),
          cost: z.number().nullable(),
          odometer: z.number().nullable(),
          note: z.string(),
        },
        vehicleLogSchema,
      )}
      fields={[
        { name: 'kind', label: 'Kind', type: 'select', options: choices(VEHICLE_LOG_KINDS) },
        { name: 'loggedOn', label: 'Date', type: 'date' },
        {
          name: 'litres',
          label: 'Litres',
          type: 'number',
          hidden: (v) => v.kind !== 'FUEL',
        },
        { name: 'cost', label: 'Cost', type: 'number' },
        { name: 'odometer', label: 'Odometer reading', type: 'number' },
        { name: 'note', label: 'Details' },
      ]}
      defaults={{
        kind: 'FUEL',
        loggedOn: today(),
        litres: null,
        cost: null,
        odometer: null,
        note: '',
      }}
      onSubmit={(body) =>
        save('POST', `/transport/vehicles/${vehicle.id}/logs`, body, 'Entry saved.')
      }
      onClose={onClose}
    />
  );
}

function FaultDialog({ vehicle, onClose }: { vehicle: VehicleEntry; onClose: () => void }) {
  const save = useSave();
  return (
    <EntityDialog
      title="Report a vehicle fault"
      description={`${vehicle.name} (${vehicle.registration}). The maintenance team receives it.`}
      submitLabel="Send to maintenance"
      schema={formSchema(
        {
          title: z.string(),
          description: z.string(),
          priority: z.string(),
          takeOutOfService: z.boolean(),
        },
        vehicleFaultSchema,
      )}
      fields={[
        { name: 'title', label: 'Fault' },
        { name: 'description', label: 'What happens', type: 'textarea' },
        {
          name: 'priority',
          label: 'Priority',
          type: 'select',
          options: choices(['LOW', 'NORMAL', 'HIGH', 'URGENT']),
        },
        {
          name: 'takeOutOfService',
          label: 'Take out of service',
          type: 'boolean',
          options: [
            { value: 'true', label: 'Yes' },
            { value: 'false', label: 'No' },
          ],
        },
      ]}
      defaults={{ title: '', description: '', priority: 'NORMAL', takeOutOfService: false }}
      onSubmit={(body) =>
        save('POST', `/transport/vehicles/${vehicle.id}/faults`, body, 'Fault reported.')
      }
      onClose={onClose}
    />
  );
}

/** Who and what is free for a span of one day. */
function Availability() {
  const [date, setDate] = useState(today);
  const [from, setFrom] = useState('09:00');
  const [to, setTo] = useState('12:00');
  const ready = !!date && !!from && !!to && to > from;
  const result = useQuery({
    queryKey: ['transport', 'availability', date, from, to],
    enabled: ready,
    queryFn: ({ signal }) =>
      getData<FleetAvailability>(
        `/transport/availability?date=${date}&from=${from}&to=${to}`,
        signal,
      ),
  });
  return (
    <Panel title="Availability">
      <div className="grid gap-3 sm:grid-cols-3">
        <TextField label="On" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <TextField
          label="From"
          type="time"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
        <TextField label="Until" type="time" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      {ready && (
        <Loaded query={result}>
          {(data) => (
            <ul aria-label="Availability" className="mt-3 divide-y text-sm">
              {[...data.vehicles, ...data.drivers].map((row) => (
                <li key={row.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <span className="font-medium">{row.name}</span>
                  <span className={row.unavailable ? 'text-danger' : ''}>
                    {row.unavailable ?? 'Free'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Loaded>
      )}
    </Panel>
  );
}

function Vehicles() {
  const { can } = useUser();
  const manages = can('transportation.manage');
  const vehicles = useQuery({
    queryKey: ['transport', 'vehicles'],
    queryFn: ({ signal }) => getData<VehicleEntry[]>('/transport/vehicles', signal),
  });
  const [open, setOpen] = useState<
    | { kind: 'edit'; vehicle?: VehicleEntry }
    | { kind: 'log' | 'fault'; vehicle: VehicleEntry }
    | null
  >(null);
  return (
    <div className="grid gap-3">
      {manages && (
        <Button className="justify-self-start" onClick={() => setOpen({ kind: 'edit' })}>
          Add vehicle
        </Button>
      )}
      <Panel title="Fleet vehicles">
        <Loaded query={vehicles}>
          {(rows) =>
            rows.length === 0 ? (
              <EmptyState title="No vehicles recorded" />
            ) : (
              <ul aria-label="Vehicles" className="divide-y text-sm">
                {rows.map((row) => (
                  <li
                    key={row.id}
                    className="flex flex-wrap items-start justify-between gap-2 py-3"
                  >
                    <div className="min-w-0">
                      <p className="font-medium">
                        {row.name} ({row.registration})
                      </p>
                      <p className="text-muted-foreground">
                        {row.seats} seats · {row.wheelchairSpaces} wheelchair · {row.facility.name}
                      </p>
                      {row.alerts.map((alert) => (
                        <p key={alert} className="font-medium text-danger">
                          {alert}
                        </p>
                      ))}
                      {row.note && <p>{row.note}</p>}
                      {row.faults.map((fault) => (
                        <p key={fault.reference}>
                          {fault.reference} · {fault.title} · {humanise(fault.status)}
                        </p>
                      ))}
                    </div>
                    <span className="flex flex-wrap items-center gap-2">
                      <State
                        value={row.status === 'AVAILABLE' ? 'OK' : 'CANCELLED'}
                        label={humanise(row.status)}
                      />
                      {manages && (
                        <>
                          <Button
                            variant="secondary"
                            aria-label={`Report fault: ${row.registration}`}
                            onClick={() => setOpen({ kind: 'fault', vehicle: row })}
                          >
                            Report fault
                          </Button>
                          <Button
                            variant="secondary"
                            aria-label={`Log: ${row.registration}`}
                            onClick={() => setOpen({ kind: 'log', vehicle: row })}
                          >
                            Log
                          </Button>
                          <Button
                            variant="secondary"
                            aria-label={`Edit vehicle: ${row.registration}`}
                            onClick={() => setOpen({ kind: 'edit', vehicle: row })}
                          >
                            Edit
                          </Button>
                        </>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )
          }
        </Loaded>
      </Panel>
      {open?.kind === 'edit' && (
        <VehicleDialog vehicle={open.vehicle} onClose={() => setOpen(null)} />
      )}
      {open?.kind === 'log' && <LogDialog vehicle={open.vehicle} onClose={() => setOpen(null)} />}
      {open?.kind === 'fault' && (
        <FaultDialog vehicle={open.vehicle} onClose={() => setOpen(null)} />
      )}
      <Availability />
    </div>
  );
}

function Drivers() {
  const { can } = useUser();
  const manages = can('transportation.manage');
  const drivers = useQuery({
    queryKey: ['transport', 'drivers'],
    queryFn: ({ signal }) => getData<DriverEntry[]>('/transport/drivers', signal),
  });
  const [open, setOpen] = useState<{ driver?: DriverEntry } | null>(null);
  return (
    <div className="grid gap-3">
      {manages && (
        <Button className="justify-self-start" onClick={() => setOpen({})}>
          Add driver
        </Button>
      )}
      <Panel title="Driver list">
        <Loaded query={drivers}>
          {(rows) =>
            rows.length === 0 ? (
              <EmptyState title="No drivers recorded" />
            ) : (
              <ul aria-label="Drivers" className="divide-y text-sm">
                {rows.map((row) => (
                  <li
                    key={row.id}
                    className="flex flex-wrap items-start justify-between gap-2 py-3"
                  >
                    <div>
                      <p className="font-medium">{row.name}</p>
                      <p className="text-muted-foreground">
                        Licence {row.licenceClass} expires {formatDay(row.licenceExpiresOn)} ·{' '}
                        {row.facility.name}
                        {row.phone && ` · ${row.phone}`}
                      </p>
                      {row.qualifications && <p>{row.qualifications}</p>}
                    </div>
                    <span className="flex flex-wrap items-center gap-2">
                      {!row.active && <Badge>Not driving</Badge>}
                      {row.licence !== 'OK' && (
                        <State value={row.licence} label={`Licence ${row.licence.toLowerCase()}`} />
                      )}
                      {manages && (
                        <Button
                          variant="secondary"
                          aria-label={`Edit driver: ${row.name}`}
                          onClick={() => setOpen({ driver: row })}
                        >
                          Edit
                        </Button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )
          }
        </Loaded>
      </Panel>
      {open && <DriverDialog driver={open.driver} onClose={() => setOpen(null)} />}
    </div>
  );
}

function Logs() {
  const logs = useQuery({
    queryKey: ['transport', 'logs'],
    queryFn: ({ signal }) => getData<VehicleLogEntry[]>('/transport/logs', signal),
  });
  return (
    <Panel title="Fuel, service and expenses">
      <Loaded query={logs}>
        {(rows) =>
          rows.length === 0 ? (
            <EmptyState title="Nothing logged" />
          ) : (
            <ul aria-label="Vehicle log" className="divide-y text-sm">
              {rows.map((row) => (
                <li key={row.id} className="py-2">
                  <p className="font-medium">
                    {humanise(row.kind)}: {row.vehicle}
                  </p>
                  <p>
                    {row.note}
                    {row.litres && ` · ${row.litres} litres`}
                    {row.cost && ` · cost ${row.cost}`}
                    {row.odometer !== null && ` · odometer ${row.odometer}`}
                  </p>
                  <p className="text-muted-foreground">
                    {formatDay(row.loggedOn)} · {row.by}
                    {row.trip && ` · ${row.trip}`}
                  </p>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
    </Panel>
  );
}

export function Fleet() {
  return (
    <div className="grid gap-4">
      <PageTitle title="Fleet" description="Vehicles, drivers and running records." />
      <Tabs
        label="Fleet"
        tabs={[
          { key: 'vehicles', label: 'Vehicles', content: <Vehicles /> },
          { key: 'drivers', label: 'Drivers', content: <Drivers /> },
          { key: 'logs', label: 'Fuel and maintenance', content: <Logs /> },
        ]}
      />
    </div>
  );
}
