'use client';

import type { DevelopmentRole, LoginResult } from '@carenest/types';
import { Alert, Button } from '@carenest/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowRight, Check, ChevronDown, UserRound } from 'lucide-react';
import { type KeyboardEvent, useEffect, useId, useState } from 'react';
import { errorMessage, getData, send } from '@/lib/api';
import { useSignedIn } from './session';

/** A searchable choice of role: typing filters, arrows move, Enter chooses. */
function RoleSelect({
  roles,
  value,
  onChange,
  disabled,
}: {
  roles: DevelopmentRole[];
  value: DevelopmentRole | null;
  onChange: (role: DevelopmentRole | null) => void;
  disabled: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [active, setActive] = useState(0);
  const wanted = search.trim().toLowerCase();
  const shown = roles.filter((item) => item.label.toLowerCase().includes(wanted));
  const list = `${id}-list`;

  // The list opens below the field, which on a short screen is below the fold.
  useEffect(() => {
    if (open) document.getElementById(list)?.scrollIntoView?.({ block: 'nearest' });
  }, [open, list]);

  const close = () => {
    setOpen(false);
    setSearch('');
    setActive(0);
  };
  const choose = (role: DevelopmentRole) => {
    onChange(role);
    close();
  };
  const move = (next: number) => {
    setActive(next);
    document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: 'nearest' });
  };
  const keys = (event: KeyboardEvent) => {
    if (event.key === 'Escape') return close();
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) return setOpen(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      if (shown.length) move((active + step + shown.length) % shown.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (open && shown[active]) choose(shown[active]);
      else setOpen(true);
    }
  };

  return (
    <div className="grid gap-1.5 compact:gap-1">
      <label htmlFor={id} className="flex items-center gap-2 text-sm font-medium">
        <UserRound aria-hidden className="size-5" />
        Select role
      </label>
      <div className="relative">
        <input
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={list}
          aria-autocomplete="list"
          aria-activedescendant={open && shown[active] ? `${id}-${active}` : undefined}
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
          placeholder="Choose a role"
          value={open ? search : (value?.label ?? '')}
          onClick={() => setOpen(true)}
          onBlur={close}
          onKeyDown={keys}
          onChange={(event) => {
            setSearch(event.target.value);
            setActive(0);
            setOpen(true);
            onChange(null);
          }}
          className="h-12 w-full rounded-xl border border-input bg-surface pr-11 pl-4 text-base placeholder:text-muted-foreground disabled:opacity-55 compact:h-11"
        />
        <ChevronDown
          aria-hidden
          className="pointer-events-none absolute top-1/2 right-4 size-5 -translate-y-1/2"
        />
      </div>
      {/* In the page rather than floating, so the card never clips it. */}
      <ul
        id={list}
        role="listbox"
        aria-label="Roles"
        hidden={!open}
        className="max-h-56 overflow-y-auto rounded-xl border bg-surface p-1 shadow-md"
      >
        {shown.map((item, index) => (
          <li
            key={item.role}
            id={`${id}-${index}`}
            role="option"
            aria-selected={item.role === value?.role}
            // Keeps focus in the input, so choosing does not first close the list.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose(item)}
            onMouseMove={() => setActive(index)}
            className={`flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-lg px-3 text-sm ${
              index === active ? 'bg-primary/10 text-primary' : ''
            }`}
          >
            {item.label}
            {item.role === value?.role && <Check aria-hidden className="size-4" />}
          </li>
        ))}
        {shown.length === 0 && (
          <li role="presentation" className="px-3 py-2 text-sm text-muted-foreground">
            No role matches.
          </li>
        )}
      </ul>
    </div>
  );
}

/**
 * Shown only in a development build, and only when the API offers it. The API decides which
 * account and permissions a role means; nothing here grants anything.
 */
export function DevelopmentLogin() {
  const signedIn = useSignedIn();
  const [role, setRole] = useState<DevelopmentRole | null>(null);
  const roles = useQuery({
    queryKey: ['auth', 'development-login'],
    queryFn: ({ signal }) => getData<DevelopmentRole[]>('/auth/development-login', signal),
    retry: false,
  });
  const login = useMutation({
    mutationFn: (chosen: string) =>
      send<LoginResult>('POST', '/auth/development-login', { role: chosen }),
    onSuccess: (result) => {
      if (result.status === 'authenticated') signedIn(result.user);
    },
  });
  // Switched off (or unreachable): the ordinary form stands alone.
  if (!roles.data) return null;
  const busy = login.isPending || login.isSuccess;

  return (
    <section aria-labelledby="development-login-heading" className="grid gap-3 compact:gap-1.5">
      <div>
        <div className="flex items-center gap-3">
          <span aria-hidden className="h-px flex-1 bg-border" />
          <h2 id="development-login-heading" className="text-lg font-bold compact:text-base">
            Development login
          </h2>
          <span className="rounded-full border border-primary px-2.5 py-0.5 text-xs font-bold text-primary">
            DEV ONLY
          </span>
          <span aria-hidden className="h-px flex-1 bg-border" />
        </div>
        <p className="mt-1 text-center text-sm text-muted-foreground compact:mt-0 compact:text-xs">
          Available in development mode only.
        </p>
      </div>
      {login.error && <Alert tone="danger">{errorMessage(login.error)}</Alert>}
      <RoleSelect roles={roles.data} value={role} onChange={setRole} disabled={busy} />
      <Button
        variant="secondary"
        className="h-12 w-full rounded-xl border-2 border-brand-solid bg-surface text-base font-semibold text-primary pointer-coarse:h-12 compact:h-11 [&_svg]:size-5"
        disabled={!role}
        loading={busy}
        onClick={() => role && login.mutate(role.role)}
      >
        {busy ? (
          'Signing in…'
        ) : (
          <>
            Continue as selected role
            <ArrowRight aria-hidden />
          </>
        )}
      </Button>
    </section>
  );
}
