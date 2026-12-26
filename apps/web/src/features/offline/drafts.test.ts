import { describe, expect, it } from 'vitest';
import { DRAFT_LIFE_MS, type Draft, refusal, usable } from './drafts';

const draft: Draft = { id: 'a', userId: 'me', path: '/care/records', body: {}, createdAt: 1000 };

describe('offline draft policy', () => {
  it('keeps only care records and checklist ticks', () => {
    expect(refusal('/care/records', { note: 'Ate well' })).toBeNull();
    expect(refusal('/care/task-items/0f8fad5b-d9cb-469f-a165-70867728950e', {})).toBeNull();
    expect(refusal('/medication/administrations', {})).toMatch(/cannot be saved/);
    expect(refusal('/care/records/x/corrections', {})).toMatch(/cannot be saved/);
  });

  it('keeps a round tick but no measurements', () => {
    const path = '/daily-reports/rounds/residents/0f8fad5b-d9cb-469f-a165-70867728950e/records';
    expect(refusal(path, { status: 'COMPLETED', data: {} })).toBeNull();
    expect(refusal(path, { data: { amount: 200 } })).toMatch(/tick and a short note/);
  });

  it('keeps notes short', () => {
    expect(refusal('/care/records', { note: 'x'.repeat(501) })).toMatch(/500/);
  });

  it('expires after a day and belongs to one person', () => {
    expect(usable(draft, 'me', 1000 + DRAFT_LIFE_MS - 1)).toBe(true);
    expect(usable(draft, 'me', 1000 + DRAFT_LIFE_MS)).toBe(false);
    expect(usable(draft, 'someone-else', 1001)).toBe(false);
  });
});
