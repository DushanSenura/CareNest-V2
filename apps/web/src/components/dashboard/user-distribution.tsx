'use client';

import { ROLES } from '@carenest/permissions';
import { Button, Dialog, DialogContent, EmptyState } from '@carenest/ui';
import { Users } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { useState } from 'react';
import { Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { roleLabel } from '@/features/navigation/config';
import { tooltipStyle } from '@/features/platform/charts';
import { allRoleCounts, type RoleCount, roleSlices } from './role-slices';

const COLORS = [1, 2, 3, 4, 5].map((index) => `var(--chart-${index})`);

/** Ranked bars with the value written beside each: readable for all twenty roles. */
function RoleBreakdown({ roles }: { roles: RoleCount[] }) {
  const largest = Math.max(1, ...roles.map((item) => item.accounts));
  return (
    <ul aria-label="Accounts by role" className="grid gap-2">
      {roles.map((item) => (
        <li
          key={item.role}
          className="grid grid-cols-[minmax(7rem,11rem)_1fr_2.5rem] items-center gap-2 text-sm"
        >
          <span className="truncate" title={roleLabel(item.role)}>
            {roleLabel(item.role)}
          </span>
          <span aria-hidden className="h-2.5">
            <span
              className="block h-full rounded-r bg-primary"
              style={{ width: `${(item.accounts / largest) * 100}%` }}
            />
          </span>
          <span className="text-right tabular-nums">{item.accounts}</span>
        </li>
      ))}
    </ul>
  );
}

export function UserDistribution({ roles, accounts }: { roles: RoleCount[]; accounts: number }) {
  const [open, setOpen] = useState(false);
  const still = useReducedMotion();
  const all = allRoleCounts(ROLES, roles);
  const total = all.reduce((sum, item) => sum + item.accounts, 0);
  const slices = roleSlices(all).map((slice, index) => ({
    name: slice.role ? roleLabel(slice.role) : 'Other roles',
    value: slice.accounts,
    fill: slice.role ? COLORS[index % COLORS.length]! : 'var(--chart-other)',
  }));
  const share = (value: number) => `${Math.round((value / total) * 100)}%`;

  if (total === 0) return <EmptyState icon={Users} title="No role assignments yet" />;
  return (
    <div className="@container grid gap-3">
      <div className="grid items-center gap-3 @sm:grid-cols-[10rem_1fr]">
        <div
          className="relative mx-auto size-40"
          role="img"
          aria-label={`${total} role assignments across ${accounts} accounts`}
        >
          <ResponsiveContainer
            width="100%"
            height="100%"
            initialDimension={{ width: 1, height: 1 }}
          >
            <PieChart>
              <Pie
                data={slices}
                dataKey="value"
                nameKey="name"
                innerRadius="68%"
                outerRadius="100%"
                paddingAngle={slices.length > 1 ? 2 : 0}
                stroke="var(--surface)"
                isAnimationActive={!still}
                animationDuration={400}
              />
              <Tooltip
                formatter={(value, name) => [`${String(value)} · ${share(Number(value))}`, name]}
                wrapperStyle={{ zIndex: 10 }}
                {...tooltipStyle}
              />
            </PieChart>
          </ResponsiveContainer>
          <p className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-2xl leading-none font-bold tabular-nums">{total}</span>
            <span className="text-xs text-muted-foreground">assignments</span>
          </p>
        </div>
        <ul aria-label="Largest roles" className="grid gap-1 text-xs">
          {slices.map((slice) => (
            <li key={slice.name} className="flex items-center gap-2">
              <span
                aria-hidden
                className="size-2.5 shrink-0 rounded-sm"
                style={{ background: slice.fill }}
              />
              <span className="min-w-0 flex-1 truncate" title={slice.name}>
                {slice.name}
              </span>
              <span className="shrink-0 tabular-nums">
                <span className="font-semibold">{slice.value}</span>
                <span className="text-muted-foreground"> · {share(slice.value)}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p className="text-xs text-muted-foreground">
        {accounts} accounts. One account can hold several roles.
      </p>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        View all roles
      </Button>
      {open && (
        <Dialog open onOpenChange={setOpen}>
          <DialogContent
            title="Role assignments"
            description={`${total} assignments across ${accounts} accounts, for all ${all.length} roles.`}
          >
            <RoleBreakdown roles={all} />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
