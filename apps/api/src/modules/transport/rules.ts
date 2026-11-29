/** Pure rules about whether a vehicle and driver can make a trip. */

export interface FleetVehicle {
  status: string;
  seats: number;
  wheelchairSpaces: number;
  serviceDueOn: string | null;
  insuranceExpiresOn: string | null;
  permitExpiresOn: string | null;
}
export interface FleetDriver {
  active: boolean;
  licenceExpiresOn: string;
}
export interface TripNeeds {
  tripDate: string;
  passengers: number;
  wheelchairRequired: boolean;
}

/**
 * Why an assignment is refused, or null. A document is valid on its expiry date. A service date is
 * a reminder, not a refusal.
 */
export function assignmentRefusal(
  trip: TripNeeds,
  vehicle: FleetVehicle,
  driver: FleetDriver,
): { code: string; message: string } | null {
  const lapsed = (date: string | null) => date !== null && date < trip.tripDate;
  if (vehicle.status !== 'AVAILABLE') {
    return { code: 'VEHICLE_UNAVAILABLE', message: 'That vehicle is not available.' };
  }
  if (trip.passengers > vehicle.seats) {
    return { code: 'TOO_FEW_SEATS', message: 'That vehicle does not have enough seats.' };
  }
  if (trip.wheelchairRequired && vehicle.wheelchairSpaces < 1) {
    return { code: 'NOT_ACCESSIBLE', message: 'That vehicle cannot carry a wheelchair.' };
  }
  if (lapsed(vehicle.insuranceExpiresOn)) {
    return { code: 'INSURANCE_EXPIRED', message: 'The insurance will have expired by that day.' };
  }
  if (lapsed(vehicle.permitExpiresOn)) {
    return { code: 'PERMIT_EXPIRED', message: 'The vehicle permit will have expired.' };
  }
  if (!driver.active) {
    return { code: 'DRIVER_INACTIVE', message: 'That driver is not active.' };
  }
  if (driver.licenceExpiresOn < trip.tripDate) {
    return { code: 'LICENCE_EXPIRED', message: 'The driver’s licence will have expired.' };
  }
  return null;
}

/** Documents and services that are past, or fall within the next 30 days. */
export function vehicleAlerts(
  vehicle: Omit<FleetVehicle, 'seats' | 'wheelchairSpaces'>,
  today: string,
  soon: string,
): string[] {
  if (vehicle.status === 'RETIRED') return [];
  return (
    [
      ['Service', vehicle.serviceDueOn, 'due'],
      ['Insurance', vehicle.insuranceExpiresOn, 'expires'],
      ['Permit', vehicle.permitExpiresOn, 'expires'],
    ] as const
  ).flatMap(([label, date, verb]) => {
    if (!date || date > soon) return [];
    if (date >= today) return [`${label} ${verb} on ${date}`];
    return [`${label} ${verb === 'due' ? 'overdue since' : 'expired on'} ${date}`];
  });
}
