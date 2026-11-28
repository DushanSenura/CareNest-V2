import { describe, expect, it, vi } from 'vitest';
import { createSystemProcessor } from './system.processor.js';

describe('system processor', () => {
  it('records an expiring heartbeat', async () => {
    const set = vi.fn(async () => 'OK');
    await createSystemProcessor(
      { set },
      () => new Date('2026-01-01T00:00:00Z'),
    )({
      name: 'heartbeat',
    });
    expect(set).toHaveBeenCalledWith(
      'carenest:worker:heartbeat',
      '2026-01-01T00:00:00.000Z',
      'EX',
      60,
    );
  });

  it('fails unknown jobs', async () => {
    const set = vi.fn(async () => 'OK');
    await expect(createSystemProcessor({ set })({ name: 'mystery' })).rejects.toThrow('mystery');
    expect(set).not.toHaveBeenCalled();
  });
});
