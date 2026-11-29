import { describe, expect, it } from 'vitest';
import { assignmentRefusal, vehicleAlerts } from './rules.js';

const trip = { tripDate: '2027-03-10', passengers: 3, wheelchairRequired: false };
const vehicle = {
  status: 'AVAILABLE',
  seats: 4,
  wheelchairSpaces: 0,
  serviceDueOn: '2027-01-01',
  insuranceExpiresOn: '2027-03-10',
  permitExpiresOn: null,
};
const driver = { active: true, licenceExpiresOn: '2027-03-10' };
const code = (...args: Parameters<typeof assignmentRefusal>) => assignmentRefusal(...args)?.code;

describe('assigning a trip', () => {
  it('accepts documents valid on the day, and only reminds about servicing', () => {
    expect(assignmentRefusal(trip, vehicle, driver)).toBeNull();
  });

  it('refuses what cannot make the trip', () => {
    expect(code(trip, { ...vehicle, status: 'OUT_OF_SERVICE' }, driver)).toBe(
      'VEHICLE_UNAVAILABLE',
    );
    expect(code({ ...trip, passengers: 5 }, vehicle, driver)).toBe('TOO_FEW_SEATS');
    expect(code({ ...trip, wheelchairRequired: true }, vehicle, driver)).toBe('NOT_ACCESSIBLE');
    expect(code(trip, { ...vehicle, insuranceExpiresOn: '2027-03-09' }, driver)).toBe(
      'INSURANCE_EXPIRED',
    );
    expect(code(trip, { ...vehicle, permitExpiresOn: '2027-03-09' }, driver)).toBe(
      'PERMIT_EXPIRED',
    );
    expect(code(trip, vehicle, { ...driver, active: false })).toBe('DRIVER_INACTIVE');
    expect(code(trip, vehicle, { ...driver, licenceExpiresOn: '2027-03-09' })).toBe(
      'LICENCE_EXPIRED',
    );
  });
});

describe('vehicle alerts', () => {
  it('lists what is past or due within the window', () => {
    expect(vehicleAlerts(vehicle, '2027-03-01', '2027-03-31')).toEqual([
      'Service overdue since 2027-01-01',
      'Insurance expires on 2027-03-10',
    ]);
    expect(vehicleAlerts({ ...vehicle, status: 'RETIRED' }, '2027-03-01', '2027-03-31')).toEqual(
      [],
    );
  });
});
