export interface RoleCount {
  role: string;
  accounts: number;
}

export const NAMED_SLICES = 5;

/** Every known role, including those nobody holds, largest first. */
export function allRoleCounts(roles: readonly string[], counted: RoleCount[]): RoleCount[] {
  const counts = new Map(counted.map((item) => [item.role, item.accounts]));
  return roles
    .map((role) => ({ role, accounts: counts.get(role) ?? 0 }))
    .sort((a, b) => b.accounts - a.accounts || a.role.localeCompare(b.role));
}

/** The largest roles by name and the rest as one `null` slice, so the chart stays readable. */
export function roleSlices(sorted: RoleCount[]): { role: string | null; accounts: number }[] {
  const held = sorted.filter((item) => item.accounts > 0);
  // Folding a single role into "Other" would only hide its name.
  if (held.length <= NAMED_SLICES + 1) return held;
  const rest = held.slice(NAMED_SLICES).reduce((sum, item) => sum + item.accounts, 0);
  return [...held.slice(0, NAMED_SLICES), { role: null, accounts: rest }];
}
