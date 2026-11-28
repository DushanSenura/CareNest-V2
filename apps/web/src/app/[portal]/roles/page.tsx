'use client';

import { Card, ErrorState, Skeleton } from '@carenest/ui';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { RequireAccess } from '@/features/auth/require-access';
import { errorMessage, getData } from '@/lib/api';
import { humanise } from '@/lib/format';

interface RoleGrant {
  key: string;
  label: string;
  permissions: string[];
}

/** Read-only: grants are defined by the application and cannot be edited here. */
function Roles() {
  const roles = useQuery({
    queryKey: ['roles'],
    queryFn: ({ signal }) => getData<RoleGrant[]>('/roles', signal),
  });
  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-semibold">Roles & permissions</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          What each role may do. Access to a record also depends on the person’s facility and
          branch.
        </p>
      </div>
      {roles.isPending ? (
        <Skeleton className="h-64" />
      ) : roles.error ? (
        <ErrorState
          title="Could not load roles"
          description={errorMessage(roles.error)}
          onRetry={() => roles.refetch()}
        />
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {roles.data.map((role) => (
            <li key={role.key}>
              <Card>
                <details className="group">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4">
                    <span className="font-medium">{role.label}</span>
                    <span className="flex items-center gap-2 text-sm text-muted-foreground">
                      {role.permissions.length} permissions
                      <ChevronDown aria-hidden className="size-4 group-open:rotate-180" />
                    </span>
                  </summary>
                  <ul className="grid gap-x-4 gap-y-1 border-t p-4 text-sm sm:grid-cols-2">
                    {role.permissions.map((permission) => {
                      const [resource = '', action = ''] = permission.split('.');
                      return (
                        <li key={permission}>
                          {humanise(resource)}: {action.replaceAll('_', ' ')}
                        </li>
                      );
                    })}
                  </ul>
                </details>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function RolesPage() {
  return (
    <RequireAccess anyOf={['staff.manage', 'admin_accounts.manage']}>
      <Roles />
    </RequireAccess>
  );
}
