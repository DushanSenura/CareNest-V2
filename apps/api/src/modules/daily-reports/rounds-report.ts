/**
 * What was done in the care rounds on a report's day, for the report itself. Records belong to
 * the calendar day they happened on, like the report's own entries, so a night round that runs
 * past midnight appears on both days and nothing is added to a report after it is finalized.
 */
import type { ReportRoundRecord } from '@carenest/types';
import {
  assistanceLabel,
  roundActivity,
  roundTitle,
  SUPPORT_PLAN_LEVELS,
} from '@carenest/validation';
import type { Prisma } from '../../generated/prisma/client.js';
import { namesOf } from '../residents/records.js';
import { addDays } from '../accommodation/state.js';
import { localParts, zonedInstant } from '../scheduling/time.js';
import { roundFluidOf, supersededRounds } from './intake.js';
import { detailOf } from './rounds-rules.js';

interface Day {
  residentId: string;
  date: string;
  timezone: string;
}

const words = (value: string) =>
  value.charAt(0) + value.slice(1).toLowerCase().replaceAll('_', ' ');

export async function loadRoundRecords(
  db: Prisma.TransactionClient,
  day: Day,
): Promise<ReportRoundRecord[]> {
  const rows = await db.careRoundRecord.findMany({
    where: {
      residentId: day.residentId,
      observedAt: {
        gte: zonedInstant(day.date, '00:00', day.timezone),
        lt: zonedInstant(addDays(day.date, 1), '00:00', day.timezone),
      },
    },
    orderBy: [{ observedAt: 'asc' }, { recordedAt: 'asc' }],
  });
  const names = await namesOf(
    db,
    rows.map((row) => row.recordedById),
  );
  const replaced = supersededRounds(rows);
  return rows.map((row) => {
    const definition = roundActivity(row.activityKey);
    const time = localParts(row.observedAt, day.timezone).time;
    return {
      id: row.id,
      round: row.round,
      roundTitle: roundTitle(row.round),
      activity: row.activityKey,
      title: definition?.title ?? words(row.activityKey),
      status: row.status,
      assistance: row.assistance,
      service: row.service,
      planned: row.plannedAssistance
        ? (SUPPORT_PLAN_LEVELS.find(([value]) => value === row.plannedAssistance)?.[1] ??
          assistanceLabel(row.plannedAssistance) ??
          null)
        : null,
      detail: detailOf(
        {
          id: row.id,
          activity: row.activityKey,
          status: row.status,
          assistance: row.assistance,
          service: row.service,
          data: row.data as Record<string, unknown>,
          note: row.note,
          time,
          by: '',
          recordedAt: '',
        },
        definition,
      ),
      note: row.note,
      time,
      at: row.observedAt.toISOString(),
      by: names(row.recordedById),
      byId: row.recordedById,
      role: row.recordedByRole,
      // A replaced record no longer says what was taken.
      fluidMl: replaced.has(row.id) ? null : roundFluidOf(row),
      clinical: !!definition?.clinical,
    };
  });
}
