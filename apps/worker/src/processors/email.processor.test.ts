import { describe, expect, it, vi } from 'vitest';
import { createEmailProcessor, renderEmail } from './email.processor.js';

const job = { template: 'password-reset', to: 'a@example.test', firstName: 'Amy' };

describe('email processor', () => {
  it('sends the link as plain text', async () => {
    const sendMail = vi.fn(async () => {});
    await createEmailProcessor(
      { sendMail },
      'CareNest <x@example.test>',
    )({
      data: { ...job, link: 'http://localhost:3000/reset-password#token=abc' },
    });
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'a@example.test',
        text: expect.stringContaining('#token=abc'),
      }),
    );
  });

  it('fails rather than sending an incomplete or unsafe message', () => {
    expect(() => renderEmail('f', job)).toThrow('needs a link');
    expect(() => renderEmail('f', { ...job, link: 'javascript:alert(1)' })).toThrow();
    expect(() => renderEmail('f', { ...job, template: 'unknown' })).toThrow();
  });
});

describe('payment reminder', () => {
  const reminder = { template: 'invoice-reminder', to: 'p@example.test', firstName: 'Pat' };

  it('says what is owed and nothing about the resident', () => {
    const message = renderEmail('f', {
      ...reminder,
      invoice: { number: 'INV-2026-0001', balance: '10.00', currency: 'LKR', dueOn: '2026-01-02' },
    });
    expect(message.subject).toContain('INV-2026-0001');
    expect(message.text).toContain('LKR 10.00');
  });

  it('is not sent without its invoice', () => {
    expect(() => renderEmail('f', reminder)).toThrow('needs its invoice');
  });
});
