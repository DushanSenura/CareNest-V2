'use client';

import Link from 'next/link';
import { isRole } from '@carenest/permissions';
import { useUser } from '@/features/auth/session';
import { ROLE_HELP } from '@/features/navigation/user-guide-text';
import { PageTitle, Panel } from '@/features/platform/section';

/** Answers that hold for every role. They describe what the application does today. */
const QUESTIONS: [question: string, answer: string][] = [
  [
    'I forgot my password. What do I do?',
    'Choose “Forgot password” on the sign-in page and follow the email. An administrator can also reset it.',
  ],
  [
    'Why is my account locked?',
    'Too many wrong passwords lock an account for a while. Wait, or ask an administrator to unlock it.',
  ],
  [
    'How do I protect my account?',
    'Turn on two-step verification under My account, and check the list of signed-in devices there.',
  ],
  [
    'Why can I not see a page or a record?',
    'What you see depends on your role, facility, branch and assigned residents. Ask an administrator if you need more.',
  ],
  [
    'Can I record care without a connection?',
    'No. CareNest saves only while it is online, so that records are never held on the device.',
  ],
  [
    'What should I do in an emergency?',
    'Follow your facility’s emergency procedure and call the emergency services. Alerts in CareNest stay inside the application and do not call anyone outside it.',
  ],
];

export function HelpCentre() {
  const { user, can, href } = useUser();
  return (
    <div className="grid grid-cols-1 gap-4">
      <PageTitle title="Help" description="Common questions and where to ask for more." />
      {isRole(user.assignment.role) && (
        <Panel title="Your role">
          <p className="text-sm">{ROLE_HELP[user.assignment.role]}</p>
        </Panel>
      )}
      <Panel title="Common questions">
        <ul className="divide-y text-sm">
          {QUESTIONS.map(([question, answer]) => (
            <li key={question}>
              <details>
                <summary className="flex min-h-11 cursor-pointer items-center py-2 font-medium">
                  {question}
                </summary>
                <p className="pb-3 text-muted-foreground">{answer}</p>
              </details>
            </li>
          ))}
        </ul>
      </Panel>
      {can('support.use') && (
        <p className="text-sm">
          Still stuck?{' '}
          <Link href={href('support')} className="font-medium text-primary underline">
            Send a support request
          </Link>
          .
        </p>
      )}
    </div>
  );
}
