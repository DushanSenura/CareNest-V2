/** The fictional accounts of the development seed, one per role. */
import type { Role } from '@carenest/permissions';

export const DEMO_DOMAIN = 'carenest.com';
export const DEMO_ORGANIZATION = 'demo-care-group';

export const demoLocalPart = (role: Role) => role.toLowerCase().replaceAll('_', '-');
export const demoEmail = (role: Role) => `${demoLocalPart(role)}@${DEMO_DOMAIN}`;
