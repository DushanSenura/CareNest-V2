/**
 * Keeps docs/user-guides.md matching the menus. It fails when a page has no description or the
 * document is out of date; run with UPDATE_GUIDES=1 to rewrite it.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROLE_DETAILS, ROLE_PERMISSIONS, ROLES, type Role } from '@carenest/permissions';
import { expect, it } from 'vitest';
import { bottomNavigation, pagesFor } from './config';
import { PAGE_HELP, ROLE_HELP } from './user-guide-text';

function guides(): string {
  const sections = ROLES.flatMap((role: Role) => {
    const { label, portalPath } = ROLE_DETAILS[role];
    const permissions = ROLE_PERMISSIONS[role];
    const phone = bottomNavigation(role, permissions).map((page) => page.label);
    return [
      `## ${label}`,
      '',
      ROLE_HELP[role],
      '',
      `Opens at \`${portalPath}\`. On a phone the bottom bar holds ${phone.join(', ')}; ` +
        'everything else is under **More**.',
      '',
      ...pagesFor(permissions, role)
        .filter((page) => page.segment)
        .map((page) => `- **${page.label}** — ${PAGE_HELP[page.segment]}`),
      '',
    ];
  });
  return [
    '# User guides by role',
    '',
    'Generated from the application menus. To change it, edit',
    '`apps/web/src/features/navigation/user-guide-text.ts` and run',
    '`UPDATE_GUIDES=1 pnpm --filter @carenest/web test`.',
    '',
    '## Everyone',
    '',
    'Sign in with your email address and password. Replace a temporary password when asked, and',
    'turn on two-step sign-in under **My account**. If you hold several roles, switch between them',
    'from the account menu. CareNest needs a connection: when you are offline nothing is saved, and',
    'if a save is interrupted the message says it was **not confirmed** — check before repeating it.',
    'Never share an account. In an emergency use your facility’s own emergency procedure; CareNest',
    'alerts stay inside the application.',
    '',
    ...sections,
  ].join('\n');
}

it('describes every page every role can open, and the document is current', () => {
  const undescribed = ROLES.flatMap((role) =>
    pagesFor(ROLE_PERMISSIONS[role])
      .filter((page) => page.segment && !PAGE_HELP[page.segment])
      .map((page) => page.segment),
  );
  expect([...new Set(undescribed)]).toEqual([]);
  // Tests run from apps/web.
  const path = resolve(process.cwd(), '../../docs/user-guides.md');
  if (process.env.UPDATE_GUIDES) writeFileSync(path, guides());
  const normalise = (text: string) => text.replace(/\r\n/g, '\n').replace(/\n+/g, '\n').trim();
  expect(normalise(readFileSync(path, 'utf8'))).toBe(normalise(guides()));
});
