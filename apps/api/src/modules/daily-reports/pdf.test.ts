import type { DailyReportDetail } from '@carenest/types';
import { DAILY_CATEGORIES } from '@carenest/validation';
import { describe, expect, it } from 'vitest';
import { renderDailyReport, runsOf } from './pdf.js';
import { summarise } from './rules.js';

const report = (status: 'DRAFT' | 'FINALIZED', notes: number): DailyReportDetail => ({
  id: 'id',
  reference: 'DRR-20260301-R-1',
  residentId: 'r',
  date: '2026-03-01',
  timezone: 'Asia/Colombo',
  status,
  locked: status !== 'DRAFT',
  editableUntil: '2026-03-01T18:30:00.000Z',
  lastSavedAt: '2026-03-01T08:00:00.000Z',
  finalizedAt: status === 'DRAFT' ? null : '2026-03-01T18:30:01.000Z',
  revision: status === 'DRAFT' ? 0 : 1,
  version: 1,
  review: { status: 'NOT_REVIEWED', by: null, note: null },
  organization: 'Fictional Care',
  facility: 'Fictional House',
  branch: null,
  content: summarise({
    resident: { name: 'නිමල් Fictional', reference: 'R-1', age: 80, room: null },
    careTeam: [],
    entries: Array.from({ length: notes }, (_, i) => ({
      id: String(i),
      category: 'HANDOVER',
      shift: 'MORNING',
      time: '08:00',
      data: { message: 'A long note for the next shift. '.repeat(6) },
      note: 'தமிழ் குறிப்பு',
      followUp: null,
      reviewReason: null,
      by: 'Fictional Carer',
      byId: 'u',
      role: 'CAREGIVER',
      recordedAt: '2026-03-01T08:00:00.000Z',
      correctsId: null,
      replaced: false,
      amendment: false,
    })),
    sources: [],
    checks: [],
    targetMl: null,
  }),
  drafts: [],
  profile: {
    careRequirements: null,
    mobilityNeeds: null,
    dietaryRequirements: null,
    allergies: null,
  },
  visible: [...DAILY_CATEGORIES],
  may: {
    add: [],
    mark: false,
    review: false,
    amend: false,
    requestCorrection: false,
    export: true,
    schedule: false,
  },
  revisions: [],
  amendments: [],
  requests: [],
});

const pages = (data: Buffer) => data.toString('latin1').match(/\/Type \/Page\b/g)!.length;
const render = (status: 'DRAFT' | 'FINALIZED', notes: number) =>
  renderDailyReport({
    report: report(status, notes),
    preparedBy: 'Fictional Nurse',
    preparedAt: new Date('2026-03-01T10:00:00Z'),
  });

describe('the printed report', () => {
  it('cuts text by script, keeping what it cannot print visible', () => {
    expect(runsOf('Tea නිමල් Zaż 中')).toEqual([
      { script: 'latin', text: 'Tea ' },
      { script: 'sinhala', text: 'නිමල් ' },
      { script: 'latin', text: 'Za' },
      { script: 'ext', text: 'ż ' },
      { script: 'latin', text: '?' },
    ]);
  });

  it('is a PDF that grows onto further pages, without blank ones', async () => {
    const short = await render('FINALIZED', 0);
    expect(short.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pages(short)).toBeLessThanOrEqual(2);
    const long = await render('DRAFT', 40);
    expect(pages(long)).toBeGreaterThan(pages(short));
    expect(pages(long)).toBeLessThan(10);
  });
});
