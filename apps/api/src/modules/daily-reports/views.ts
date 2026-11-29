import type { CorrectionRequestEntry } from '@carenest/types';
import type { DailyCorrectionRequest } from '../../generated/prisma/client.js';

export const correctionEntry = (
  row: DailyCorrectionRequest,
  resident: string,
  date: string,
  name: (id: string) => string,
): CorrectionRequestEntry => ({
  id: row.id,
  reportId: row.reportId,
  resident,
  date,
  category: row.category,
  reason: row.reason,
  correction: row.correction,
  status: row.status,
  by: name(row.requestedById),
  at: row.requestedAt.toISOString(),
  resolution: row.resolution,
});
