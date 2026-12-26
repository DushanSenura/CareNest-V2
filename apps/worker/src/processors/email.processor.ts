import { APP, TOKEN_LIFETIME_MINUTES } from '@carenest/constants';
import { z } from 'zod';

const jobSchema = z.object({
  template: z.enum([
    'password-reset',
    'email-verification',
    'account-locked',
    'email-changed',
    'password-changed',
    'test-message',
    'invoice-reminder',
    'notification',
  ]),
  to: z.email(),
  firstName: z.string().max(80),
  link: z.url({ protocol: /^https?$/ }).optional(),
  invoice: z
    .object({
      number: z.string().max(24),
      balance: z.string().max(20),
      currency: z.string().length(3),
      dueOn: z.iso.date(),
    })
    .optional(),
});

type Job = z.infer<typeof jobSchema>;

export interface MailMessage {
  from: string;
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  sendMail(message: MailMessage): Promise<unknown>;
}

const CONTACT = 'If this was not you, contact your administrator.';

function requireLink(job: Job): string {
  if (!job.link) throw new Error(`The ${job.template} message needs a link`);
  return job.link;
}

const templates: Record<Job['template'], (job: Job) => { subject: string; lines: string[] }> = {
  'invoice-reminder': ({ invoice }) => {
    if (!invoice) throw new Error('A reminder needs its invoice');
    return {
      subject: `Payment reminder: invoice ${invoice.number}`,
      lines: [
        `Invoice ${invoice.number} was due on ${invoice.dueOn}.`,
        `${invoice.currency} ${invoice.balance} is still owed.`,
        'If you have already paid, please disregard this message.',
      ],
    };
  },
  'password-reset': (job) => ({
    subject: `Reset your ${APP.name} password`,
    lines: [
      'Use this link to choose a new password:',
      requireLink(job),
      `It works once and expires in ${TOKEN_LIFETIME_MINUTES.passwordReset} minutes.`,
      'If you did not ask for it, you can ignore this message.',
    ],
  }),
  'email-verification': (job) => ({
    subject: `Verify your ${APP.name} email address`,
    lines: [
      'Use this link to confirm this email address:',
      requireLink(job),
      `It works once and expires in ${TOKEN_LIFETIME_MINUTES.emailVerification / 60} hours.`,
    ],
  }),
  'account-locked': () => ({
    subject: `${APP.name} account temporarily locked`,
    lines: [
      'Your account was locked for a short time after repeated failed sign-in attempts.',
      'Wait and try again, or reset your password to regain access.',
      CONTACT,
    ],
  }),
  'email-changed': () => ({
    subject: `${APP.name} email address changed`,
    lines: ['The email address of your account was changed by an administrator.', CONTACT],
  }),
  'test-message': () => ({
    subject: `${APP.name} test message`,
    lines: ['This confirms that the platform can send email. No action is needed.'],
  }),
  // Deliberately says nothing about the resident or the subject.
  notification: (job) => ({
    subject: `You have a new ${APP.name} notification`,
    lines: ['Sign in to read it:', requireLink(job)],
  }),
  'password-changed': () => ({
    subject: `${APP.name} password changed`,
    lines: ['The password of your account was changed.', CONTACT],
  }),
};

/** Plain text only: nothing to escape and no tracking content. */
export function renderEmail(from: string, data: unknown): MailMessage {
  const job = jobSchema.parse(data);
  const { subject, lines } = templates[job.template](job);
  return {
    from,
    to: job.to,
    subject,
    text: [`Hello ${job.firstName},`, ...lines, `— ${APP.name}`].join('\n\n'),
  };
}

export function createEmailProcessor(mailer: Mailer, from: string) {
  return async function processEmailJob(job: { data: unknown }): Promise<void> {
    await mailer.sendMail(renderEmail(from, job.data));
  };
}
