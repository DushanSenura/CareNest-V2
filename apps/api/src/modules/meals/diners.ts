/** Who is served, and the little the kitchen and carers need to know about them. */
import { Injectable } from '@nestjs/common';
import type { AllergyWarning } from '@carenest/types';
import type { Principal } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { allergyWarnings } from '../clinical/allergy-warnings.js';
import { OCCUPYING, residentScope } from '../residents/access.js';

export const dinerSelect = {
  id: true,
  firstName: true,
  lastName: true,
  dietaryRequirements: true,
  facility: { select: { id: true, name: true } },
  dietPlans: { where: { status: 'ACTIVE' as const } },
  bedAllocations: {
    where: { endsOn: null },
    select: { bed: { select: { label: true, room: { select: { number: true } } } } },
  },
} satisfies Prisma.ResidentSelect;
export type DinerRow = Prisma.ResidentGetPayload<{ select: typeof dinerSelect }>;

export const roomOf = (row: Pick<DinerRow, 'bedAllocations'>) => {
  const bed = row.bedAllocations[0]?.bed;
  return bed ? `${bed.room.number} · ${bed.label}` : null;
};

/** Allergies that matter at the table: medication allergies are left out. */
export async function foodAllergies(
  db: Prisma.TransactionClient,
  residentIds: string[],
): Promise<(residentId: string) => AllergyWarning> {
  const all = await allergyWarnings(db, residentIds);
  return (residentId) => {
    const { state, items } = all(residentId);
    const food = items.filter((item) => item.category !== 'MEDICATION');
    return {
      state: food.length > 0 ? 'RECORDED' : state === 'NOT_RECORDED' ? state : 'NONE_KNOWN',
      items: food,
    };
  };
}

@Injectable()
export class Diners {
  /**
   * Current residents the caller may feed or plan for: their place, and for caregivers only the
   * people assigned to them.
   */
  where(actor: Principal): Prisma.ResidentWhereInput {
    return { AND: [residentScope(actor), { status: { in: [...OCCUPYING] } }] };
  }
}
