/**
 * What the registration wizard adds to the admission workflow: its own submission checks, and the
 * move of intake information into the resident's records on approval and admission.
 */
import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  registrationGaps,
  registrationOptionLabel,
  type RegistrationData,
  type RegistrationEntry,
  type RegistrationStepKey,
} from '@carenest/validation';
import type { Principal } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { CareRole, ConsentType } from '../../generated/prisma/enums.js';
import { fromDate, toDate } from '../residents/records.js';
import { CARE_ROLE_HOLDERS, carerFilter } from '../residents/residents.service.js';
import { findDuplicates } from './registration.duplicates.js';

export type ApplicationRecord = Prisma.AdmissionApplicationGetPayload<object>;

/** Wizard fields stored in the application's own columns, which stay authoritative for them. */
export const COLUMNS: Partial<Record<RegistrationStepKey, readonly string[]>> = {
  personal: [
    'firstName',
    'lastName',
    'preferredName',
    'dateOfBirth',
    'gender',
    'nationalId',
    'preferredLanguage',
  ],
  admission: ['requestedStartOn'],
  physical: ['mobilityNeeds'],
  nutrition: ['dietaryRequirements'],
  care: ['careRequirements'],
  financial: ['financialArrangement'],
};

export interface Stored {
  steps?: RegistrationData;
  duplicateReview?: { note: string; by: string; at: string; references: string[] };
}

export const storedOf = (row: ApplicationRecord) => (row.registration ?? {}) as Stored;

/** The saved steps with the column values laid over them. */
export function dataOf(row: ApplicationRecord): RegistrationData {
  const data: RegistrationData = { ...storedOf(row).steps };
  const columns = row as unknown as Record<string, unknown>;
  for (const [step, names] of Object.entries(COLUMNS)) {
    const key = step as RegistrationStepKey;
    const values = { ...data[key] };
    for (const name of names) {
      const value = columns[name];
      if (value instanceof Date) values[name] = fromDate(value);
      else if (typeof value === 'string') values[name] = value;
      else delete values[name];
    }
    data[key] = values;
  }
  return data;
}

const list = (data: RegistrationData, step: RegistrationStepKey, name: string) =>
  (data[step]?.[name] as RegistrationEntry[] | undefined) ?? [];
const str = (value: unknown) => (typeof value === 'string' && value ? value : null);

/** Guardians, family and emergency contacts, in the order they should be called. */
export function contactsOf(data: RegistrationData) {
  return (['guardians', 'members', 'emergencyContacts'] as const)
    .flatMap((group) =>
      list(data, 'family', group).map((entry) => {
        const isGuardian = group === 'guardians';
        const isEmergency = group === 'emergencyContacts' || entry.isEmergency === true;
        const authority = str(entry.authorityType);
        return {
          priority: isEmergency ? Number(entry.priority || 50) : 100,
          contact: {
            name: str(entry.name),
            relationship: registrationOptionLabel(str(entry.relationship) ?? 'OTHER'),
            phone: str(entry.phone),
            email: str(entry.email),
            isEmergency,
            isGuardian,
            // Recorded as stated, and said to be unverified.
            legalAuthority:
              isGuardian && authority && authority !== 'NONE'
                ? `${registrationOptionLabel(authority)} (not verified)${
                    entry.authorityScope ? `: ${entry.authorityScope}` : ''
                  }`.slice(0, 240)
                : null,
          },
        };
      }),
    )
    .filter((item) => item.contact.name)
    .sort((a, b) => a.priority - b.priority)
    .map((item) => ({ ...item.contact, name: item.contact.name! }));
}

/** Guardians and family members marked “Create a family login”, who have an email address. */
export function familyLoginsOf(row: ApplicationRecord) {
  const data = dataOf(row);
  const seen = new Set<string>();
  return (['guardians', 'members'] as const)
    .flatMap((group) => list(data, 'family', group))
    .filter((entry) => entry.wantsLogin === true)
    .flatMap((entry) => {
      const name = str(entry.name)?.trim() ?? '';
      const email = str(entry.email)?.trim().toLowerCase() ?? '';
      if (!name || seen.has(email)) return [];
      seen.add(email);
      const [firstName = '', ...rest] = name.split(/\s+/);
      return [
        {
          name,
          email,
          firstName,
          lastName: rest.join(' ') || firstName,
          relationship: registrationOptionLabel(str(entry.relationship) ?? 'OTHER'),
        },
      ];
    });
}

/**
 * Allergies supplied at registration are not clinical allergy records, so they are stated, as
 * unverified, where care staff will read them.
 */
export function careSummaryOf(data: RegistrationData): string | null {
  const allergies = list(data, 'medication', 'allergies')
    .filter((item) => item.substance)
    .map((item) =>
      [item.substance, item.severity && registrationOptionLabel(String(item.severity))]
        .filter(Boolean)
        .join(', '),
    );
  const text = [
    allergies.length && `Reported allergies, not clinically verified: ${allergies.join('; ')}.`,
    str(data.care?.careRequirements),
  ]
    .filter(Boolean)
    .join('\n');
  return text.slice(0, 2000) || null;
}

export function residentFromRegistration(row: ApplicationRecord) {
  if (!row.registration) return null;
  const data = dataOf(row);
  return {
    phone: str(data.personal?.phone),
    careRequirements: careSummaryOf(data),
    contacts: contactsOf(data),
  };
}

/**
 * Carries what a saved step changed to the resident record. Only changed values are written, so an
 * edit made on the resident record is not undone by saving something else here.
 */
export async function syncResident(
  tx: Prisma.TransactionClient,
  step: RegistrationStepKey,
  before: ApplicationRecord,
  after: ApplicationRecord,
) {
  const values = (row: ApplicationRecord) => {
    const data = dataOf(row);
    return {
      firstName: row.firstName,
      lastName: row.lastName,
      preferredName: row.preferredName,
      dateOfBirth: row.dateOfBirth,
      gender: row.gender,
      nationalId: row.nationalId,
      preferredLanguage: row.preferredLanguage,
      mobilityNeeds: row.mobilityNeeds,
      dietaryRequirements: row.dietaryRequirements,
      phone: str(data.personal?.phone),
      careRequirements: careSummaryOf(data),
    };
  };
  if (!['personal', 'physical', 'nutrition', 'care', 'medication'].includes(step)) return;
  const old = values(before);
  const changed = Object.fromEntries(
    Object.entries(values(after)).filter(
      ([key, value]) => String(value) !== String(old[key as keyof typeof old]),
    ),
  );
  // Submission guarantees a date of birth, and the resident record must keep one.
  if (changed.dateOfBirth === null) delete changed.dateOfBirth;
  if (!Object.keys(changed).length) return;
  await tx.resident.update({
    where: { id: before.residentId! },
    data: { ...changed, version: { increment: 1 } },
  });
}

export async function assertSubmittable(tx: Prisma.TransactionClient, row: ApplicationRecord) {
  if (!row.registration) return;
  const gaps = registrationGaps(dataOf(row));
  if (gaps.length) {
    throw new BadRequestException({
      code: 'REGISTRATION_INCOMPLETE',
      message: `The registration is missing ${gaps.length} item(s). See the review step.`,
      details: gaps.map((gap) => ({ path: gap.step, message: gap.message })),
    });
  }
  const reviewed = new Set(storedOf(row).duplicateReview?.references);
  if ((await findDuplicates(tx, row)).some((match) => !reviewed.has(match.reference))) {
    throw new ConflictException({
      code: 'DUPLICATE_REVIEW_REQUIRED',
      message: 'Possible existing records need to be reviewed on the review step.',
    });
  }
}

/**
 * Records the consents and care team gathered at registration, and returns the bed to allocate.
 * Consent already on the resident record wins over what the wizard holds.
 */
export async function completeAdmission(
  tx: Prisma.TransactionClient,
  actor: Principal,
  row: ApplicationRecord,
  residentId: string,
): Promise<{ bedId: string | null }> {
  if (!row.registration) return { bedId: null };
  const data = dataOf(row);
  const existing = await tx.residentConsent.findMany({
    where: { residentId },
    select: { type: true },
  });
  const recorded = new Set<string>(existing.map((item) => item.type));
  for (const item of list(data, 'consent', 'consents')) {
    const type = str(item.type);
    const decision = item.decision;
    if (!type || recorded.has(type) || (decision !== 'GRANTED' && decision !== 'REFUSED')) continue;
    recorded.add(type);
    await tx.residentConsent.create({
      data: {
        residentId,
        type: type as ConsentType,
        decision,
        givenBy: String(item.givenBy),
        relationship: str(item.relationship),
        effectiveOn: toDate(String(item.effectiveOn)),
        notes:
          [item.authority && `Authority: ${item.authority}`, item.notes]
            .filter(Boolean)
            .join('. ')
            .slice(0, 1000) || null,
        recordedById: actor.userId,
      },
    });
  }
  const assigned = new Set<string>();
  let primary = false;
  for (const item of list(data, 'care', 'team')) {
    const careRole = str(item.careRole) as CareRole | null;
    const userId = str(item.userId);
    if (!careRole || !userId || assigned.has(userId)) continue;
    if (careRole === 'PRIMARY_CAREGIVER' && primary) continue;
    const eligible = await tx.userRole.findFirst({
      where: { ...carerFilter(row, [CARE_ROLE_HOLDERS[careRole]]), userId },
    });
    if (!eligible) {
      throw new ConflictException({
        code: 'STAFF_NOT_ELIGIBLE',
        message: 'A chosen care team member no longer holds that role here. Update the care team.',
      });
    }
    assigned.add(userId);
    primary ||= careRole === 'PRIMARY_CAREGIVER';
    await tx.residentAssignment.create({
      data: { residentId, userId, careRole, assignedById: actor.userId },
    });
  }
  const allocate = data.accommodation?.allocation === 'ALLOCATE_ON_ADMISSION';
  return { bedId: allocate ? str(data.accommodation?.bedId) : null };
}
