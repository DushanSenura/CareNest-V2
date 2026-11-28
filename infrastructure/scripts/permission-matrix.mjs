/** Regenerates docs/permission-matrix.md. Run `pnpm build` first. */
import { writeFileSync } from 'node:fs';
import {
  hasPermission,
  PERMISSIONS,
  ROLE_DETAILS,
  ROLES,
} from '../../packages/permissions/dist/index.js';

const row = (cells) => `| ${cells.join(' | ')} |`;
const lines = [
  '# Permission matrix',
  '',
  'Generated from `packages/permissions`. Do not edit; run `pnpm docs:permissions`.',
  '',
  row(['Permission', ...ROLES.map((role) => ROLE_DETAILS[role].idPrefix)]),
  row(['---', ...ROLES.map(() => ':-:')]),
  ...PERMISSIONS.map((permission) =>
    row([
      `\`${permission}\``,
      ...ROLES.map((role) => (hasPermission(role, permission) ? '✓' : '')),
    ]),
  ),
  '',
  ROLES.map((role) => `${ROLE_DETAILS[role].idPrefix} = ${ROLE_DETAILS[role].label}`).join(' · '),
  '',
  'Scope rules and open decisions: [permissions/README.md](permissions/README.md).',
  '',
];
writeFileSync(new URL('../../docs/permission-matrix.md', import.meta.url), lines.join('\n'));
