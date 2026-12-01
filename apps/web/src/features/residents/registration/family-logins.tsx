'use client';

import type { FamilyLinkEntry, RegistrationDetail } from '@carenest/types';
import { Alert, Badge, Button } from '@carenest/ui';
import { type RegistrationEntry, registrationOptionLabel } from '@carenest/validation';
import { useQuery } from '@tanstack/react-query';
import { UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useUser } from '@/features/auth/session';
import { NewLink, type NewLinkPerson } from '@/features/family/staff';
import { Loaded, Panel } from '@/features/platform/section';
import { getData } from '@/lib/api';
import { humanise } from '@/lib/format';

function personOf(entry: RegistrationEntry): NewLinkPerson & { name: string; wants: boolean } {
  const name = String(entry.name ?? '').trim();
  const [firstName = '', ...rest] = name.split(/\s+/);
  return {
    name,
    firstName,
    lastName: rest.join(' '),
    email: String(entry.email ?? ''),
    relationship: entry.relationship ? registrationOptionLabel(String(entry.relationship)) : '',
    wants: entry.wantsLogin === true,
  };
}

function Accounts({ registration }: { registration: RegistrationDetail }) {
  const { id: residentId } = registration.resident!;
  const [creating, setCreating] = useState<NewLinkPerson | null>(null);
  const [password, setPassword] = useState('');
  const links = useQuery({
    queryKey: ['family-access/links', residentId],
    queryFn: ({ signal }) =>
      getData<FamilyLinkEntry[]>(
        `/family-access/links?residentId=${residentId}&pageSize=100`,
        signal,
      ),
  });
  const family = registration.data.family ?? {};
  const people = (['guardians', 'members'] as const)
    .flatMap((group) => (family[group] as RegistrationEntry[] | undefined) ?? [])
    .map(personOf)
    .filter((person) => person.name)
    .sort((a, b) => Number(b.wants) - Number(a.wants));

  return (
    <div className="grid gap-3 text-sm">
      {password && (
        <Alert tone="success">
          Account created. Give the family member this temporary password now; it is not shown
          again:{' '}
          <strong data-testid="temporary-password" className="break-all">
            {password}
          </strong>
        </Alert>
      )}
      <Loaded query={links}>
        {(items) => (
          <ul aria-label="Family logins" className="divide-y">
            {people.map((person, index) => {
              const link = items.find(
                (item) =>
                  item.status === 'ACTIVE' &&
                  !!person.email &&
                  item.account.email.toLowerCase() === person.email.toLowerCase(),
              );
              return (
                <li key={index} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className="font-medium break-words">
                      {person.name}
                      {person.relationship && ` · ${person.relationship}`}
                    </p>
                    <p className="break-words text-muted-foreground">
                      {link
                        ? `Can see: ${link.scopes.map(humanise).join(', ')}`
                        : person.email || 'No email recorded'}
                    </p>
                  </div>
                  {link ? (
                    <Badge tone={link.effective ? 'success' : 'warning'}>
                      {link.effective ? 'Has access' : 'Waiting for consent'}
                    </Badge>
                  ) : (
                    <div className="flex items-center gap-2">
                      {person.wants && <Badge tone="warning">Login requested</Badge>}
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={`Create family login for ${person.name}`}
                        onClick={() => setCreating(person)}
                      >
                        <UserPlus aria-hidden />
                        Create family login
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Loaded>
      {people.length === 0 && (
        <p className="text-muted-foreground">No guardian or family member was recorded.</p>
      )}
      {creating && (
        <NewLink
          residentId={residentId}
          person={creating}
          onCreated={setPassword}
          onClose={() => setCreating(null)}
        />
      )}
    </div>
  );
}

/**
 * Family accounts see only the resident they are linked to, and only what is chosen. An account
 * needs a resident record and consent or legal authority, so it is offered after approval.
 */
export function FamilyLogins({ registration }: { registration: RegistrationDetail }) {
  const { can } = useUser();
  return (
    <Panel title="Family login accounts">
      {!can('family_access.manage') ? (
        <p className="text-sm text-muted-foreground">
          An Admin or Care Manager creates family logins, once the resident is admitted.
        </p>
      ) : !registration.resident ? (
        <p className="text-sm text-muted-foreground">
          Tick “Create a family login” on the person above. The account is created here after the
          registration is submitted, with the resident’s consent to information sharing or legal
          authority. It shows that person this resident only.
        </p>
      ) : (
        <Accounts registration={registration} />
      )}
    </Panel>
  );
}
