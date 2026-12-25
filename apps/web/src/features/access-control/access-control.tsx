'use client';

import {
  ACCESS_AREAS,
  type AccessArea,
  type AccessTier,
  levelOf,
  permissionsAtLevel,
  TIER_LABELS,
} from '@carenest/permissions';
import type {
  AccessDetail,
  AccessMemberEntry,
  AccessOrganization,
  AccessRoleEntry,
} from '@carenest/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  cn,
  EmptyState,
  Input,
  SelectMenuField,
  TextareaField,
} from '@carenest/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, ShieldCheck, UserRound } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ResourceList } from '@/components/tables/resource-list';
import { Tabs } from '@/components/navigation/tabs';
import { useUser } from '@/features/auth/session';
import { Loaded, PageTitle } from '@/features/platform/section';
import { errorMessage, getData, send } from '@/lib/api';
import { humanise } from '@/lib/format';

type Subject = { kind: 'ROLE'; key: string } | { kind: 'USER'; id: string };
type Effect = 'GRANT' | 'REVOKE' | 'DEFAULT';

const pathOf = (subject: Subject) =>
  subject.kind === 'ROLE' ? `roles/${subject.key}` : `members/${subject.id}`;
const withOrganization = (path: string, organizationId: string) =>
  `/access-control/${path}${organizationId ? `?organizationId=${organizationId}` : ''}`;
const label = (permission: string) => humanise(permission.split('.')[1]!);

/** One row of the areas: the name, a level to choose, and every permission beneath it. */
function Area({
  area,
  base,
  desired,
  grantable,
  onChange,
}: {
  area: AccessArea;
  base: Set<string>;
  desired: Set<string>;
  grantable: Set<string>;
  onChange: (next: Set<string>) => void;
}) {
  const [open, setOpen] = useState(false);
  const level = levelOf(area, desired);
  const name = humanise(area.resource);
  const changed = area.permissions.some(
    (item) => !item.fixed && desired.has(item.key) !== base.has(item.key),
  );
  /** A level needs everything up to it to be held already, or to be something that may be given. */
  const reachable = (tier: AccessTier | null) =>
    permissionsAtLevel(area, tier).every((key) => base.has(key) || grantable.has(key));
  const choose = (tier: AccessTier | null) => {
    const next = new Set(desired);
    for (const item of area.permissions) {
      if (item.fixed) continue;
      next.delete(item.key);
    }
    for (const key of permissionsAtLevel(area, tier)) next.add(key);
    // What a fixed permission already is stays as it is.
    for (const item of area.permissions) if (item.fixed && base.has(item.key)) next.add(item.key);
    onChange(next);
  };
  const options: { tier: AccessTier | null; text: string }[] = [
    { tier: null, text: 'None' },
    ...area.tiers.map((tier) => ({ tier, text: TIER_LABELS[tier] })),
  ];
  const editable = area.permissions.some((item) => !item.fixed);

  return (
    <li className="grid gap-2 py-3" aria-label={name}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex min-h-10 items-center gap-1.5 text-left font-medium"
        >
          {open ? (
            <ChevronDown aria-hidden className="size-4" />
          ) : (
            <ChevronRight aria-hidden className="size-4" />
          )}
          {name}
          {changed && <Badge tone="warning">Changed</Badge>}
          {level === 'CUSTOM' && <Badge tone="neutral">Custom</Badge>}
        </button>
        {editable ? (
          <div role="radiogroup" aria-label={`${name} access`} className="flex flex-wrap gap-1">
            {options.map(({ tier, text }) => {
              const selected = level === tier || (tier === null && level === null);
              const usable = reachable(tier);
              return (
                <button
                  key={text}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={`${name}: ${text}`}
                  disabled={!usable}
                  title={usable ? undefined : 'Includes access you cannot give'}
                  onClick={() => choose(tier)}
                  className={cn(
                    'min-h-9 rounded-lg border px-3 text-sm pointer-coarse:min-h-11 disabled:cursor-not-allowed disabled:opacity-45',
                    selected
                      ? 'border-primary bg-primary/10 font-medium text-primary'
                      : 'bg-surface hover:bg-primary/5',
                  )}
                >
                  {text}
                </button>
              );
            })}
          </div>
        ) : (
          <span className="text-sm text-muted-foreground">Fixed. Not changed here.</span>
        )}
      </div>
      {open && (
        <ul aria-label={`${name} permissions`} className="grid gap-1 pl-6 sm:grid-cols-2">
          {area.permissions.map((item) => {
            const on = desired.has(item.key);
            const mayToggle =
              !item.fixed && (on ? true : base.has(item.key) || grantable.has(item.key));
            return (
              <li key={item.key}>
                <label
                  className={cn(
                    'flex min-h-10 items-center gap-2 text-sm',
                    !mayToggle && 'text-muted-foreground',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={!mayToggle}
                    onChange={(event) => {
                      const next = new Set(desired);
                      if (event.target.checked) next.add(item.key);
                      else next.delete(item.key);
                      onChange(next);
                    }}
                  />
                  <span className="min-w-0 break-words">
                    {label(item.key)}
                    <span className="text-xs text-muted-foreground">
                      {' '}
                      · {TIER_LABELS[item.tier]}
                      {item.fixed && ' · fixed'}
                      {on !== base.has(item.key) && ' · changed'}
                    </span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

function Editor({
  subject,
  organizationId,
  onSaved,
}: {
  subject: Subject;
  organizationId: string;
  onSaved: () => void;
}) {
  const queryClient = useQueryClient();
  const detail = useQuery({
    queryKey: ['access-control', 'detail', organizationId, subject],
    queryFn: ({ signal }) =>
      getData<AccessDetail>(withOrganization(pathOf(subject), organizationId), signal),
  });
  return (
    <Loaded query={detail}>
      {(data) => (
        <EditorBody
          // Remounted when the saved state changes, so the form starts from it.
          key={`${data.effective.join()}|${data.overrides.length}`}
          data={data}
          onSaved={() => {
            void queryClient.invalidateQueries({ queryKey: ['access-control'] });
            void queryClient.invalidateQueries({ queryKey: ['access-control/members'] });
            onSaved();
          }}
          subject={subject}
          organizationId={organizationId}
        />
      )}
    </Loaded>
  );
}

function EditorBody({
  data,
  subject,
  organizationId,
  onSaved,
}: {
  data: AccessDetail;
  subject: Subject;
  organizationId: string;
  onSaved: () => void;
}) {
  const base = useMemo(() => new Set(data.base), [data.base]);
  const grantable = useMemo(() => new Set(data.grantable), [data.grantable]);
  const current = useMemo(() => new Set(data.effective), [data.effective]);
  const existing = useMemo(
    () => new Map(data.overrides.map((row) => [row.permission, row.effect])),
    [data.overrides],
  );
  const [desired, setDesired] = useState<Set<string>>(new Set(data.effective));
  const [search, setSearch] = useState('');
  const [onlyChanged, setOnlyChanged] = useState(false);
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);

  // What to send: for each permission, whether it should now be granted, revoked or left as the base.
  const changes = useMemo(() => {
    const out: { permission: string; effect: Effect }[] = [];
    for (const area of ACCESS_AREAS) {
      for (const item of area.permissions) {
        if (item.fixed) continue;
        const wanted: Effect =
          desired.has(item.key) === base.has(item.key)
            ? 'DEFAULT'
            : desired.has(item.key)
              ? 'GRANT'
              : 'REVOKE';
        const now: Effect = existing.get(item.key) ?? 'DEFAULT';
        if (wanted !== now) out.push({ permission: item.key, effect: wanted });
      }
    }
    return out;
  }, [desired, base, existing]);
  const grants = changes.filter((item) => item.effect === 'GRANT').length;
  const revokes = changes.filter((item) => item.effect === 'REVOKE').length;
  const dirty = changes.length > 0;
  const term = search.trim().toLowerCase();
  const areas = ACCESS_AREAS.filter((area) => {
    if (
      term &&
      !`${humanise(area.resource)} ${area.permissions.map((p) => p.key).join(' ')}`
        .toLowerCase()
        .includes(term)
    ) {
      return false;
    }
    if (onlyChanged) {
      return area.permissions.some((p) => !p.fixed && desired.has(p.key) !== base.has(p.key));
    }
    return true;
  });

  const run = async (path: string, method: 'PUT' | 'POST', body: object, message: string) => {
    setSaving(true);
    setProblem('');
    try {
      await send(method, withOrganization(path, organizationId), body);
      toast.success(message);
      setReason('');
      onSaved();
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };
  const needReason = () => {
    if (reason.trim()) return false;
    setProblem('Say why, so the change can be understood later.');
    return true;
  };

  const heading = data.subject.kind === 'ROLE' ? `${data.subject.label} role` : data.subject.name;
  return (
    <div className="grid min-w-0 gap-4">
      <Card className="grid gap-1 p-4">
        <h2 className="text-lg font-semibold break-words">{heading}</h2>
        <p className="text-sm text-muted-foreground">
          {data.subject.kind === 'ROLE'
            ? `Applies to everyone with this role in the organization (${data.subject.members}). A change made for one person outweighs it.`
            : `${data.subject.email} · ${data.subject.roles.map((role) => role.label).join(', ')}. Changes here apply to this person only.`}
        </p>
        {data.overrides.length > 0 && (
          <p className="text-sm">
            {data.overrides.length} {data.overrides.length === 1 ? 'change' : 'changes'} from the
            default are in force.
          </p>
        )}
      </Card>

      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <Input
          type="search"
          aria-label="Search areas and permissions"
          placeholder="Search areas and permissions"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <label className="flex min-h-10 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={onlyChanged}
            onChange={(event) => setOnlyChanged(event.target.checked)}
          />
          Only changed areas
        </label>
      </div>

      <Card className="px-4">
        {areas.length === 0 ? (
          <EmptyState title="Nothing matches" />
        ) : (
          <ul aria-label="Areas" className="divide-y">
            {areas.map((area) => (
              <Area
                key={area.resource}
                area={area}
                base={base}
                desired={desired}
                grantable={grantable}
                onChange={setDesired}
              />
            ))}
          </ul>
        )}
      </Card>

      <Card className="sticky bottom-2 z-10 grid gap-3 p-4 shadow-lg">
        <p aria-live="polite" className="text-sm font-medium">
          {dirty
            ? `${changes.length} unsaved ${changes.length === 1 ? 'change' : 'changes'}: ${grants} to add, ${revokes} to remove${
                changes.length - grants - revokes
                  ? `, ${changes.length - grants - revokes} back to default`
                  : ''
              }.`
            : 'No unsaved changes.'}
        </p>
        {dirty && (
          <ul aria-label="Unsaved changes" className="max-h-28 overflow-auto text-sm">
            {changes.map((item) => (
              <li key={item.permission} className="break-words">
                <Badge
                  tone={
                    item.effect === 'REVOKE'
                      ? 'danger'
                      : item.effect === 'GRANT'
                        ? 'success'
                        : 'neutral'
                  }
                >
                  {item.effect === 'REVOKE'
                    ? 'Remove'
                    : item.effect === 'GRANT'
                      ? 'Add'
                      : 'Default'}
                </Badge>{' '}
                {humanise(item.permission.split('.')[0]!)} · {label(item.permission)}
              </li>
            ))}
          </ul>
        )}
        <TextareaField
          label="Why is this changing?"
          hint="Kept with the change, and shown in the audit log."
          value={reason}
          maxLength={500}
          onChange={(event) => setReason(event.target.value)}
        />
        {problem && <Alert tone="danger">{problem}</Alert>}
        <div className="flex flex-wrap justify-end gap-2">
          {data.overrides.length > 0 && (
            <Button
              variant="secondary"
              disabled={saving}
              onClick={() => {
                if (needReason()) return;
                void run(
                  `${pathOf(subject)}/reset`,
                  'POST',
                  { reason: reason.trim() },
                  'Back to the default access.',
                );
              }}
            >
              Reset to default
            </Button>
          )}
          <Button
            variant="secondary"
            disabled={!dirty || saving}
            onClick={() => {
              setDesired(new Set(current));
              setProblem('');
            }}
          >
            Discard
          </Button>
          <Button
            disabled={!dirty}
            loading={saving}
            onClick={() => {
              if (needReason()) return;
              void run(
                pathOf(subject),
                'PUT',
                { changes, reason: reason.trim() },
                'Access changed.',
              );
            }}
          >
            Save changes
          </Button>
        </div>
      </Card>
    </div>
  );
}

function RoleList({
  organizationId,
  selected,
  onSelect,
}: {
  organizationId: string;
  selected: string | null;
  onSelect: (key: string) => void;
}) {
  const roles = useQuery({
    queryKey: ['access-control', 'roles', organizationId],
    queryFn: ({ signal }) =>
      getData<AccessRoleEntry[]>(withOrganization('roles', organizationId), signal),
  });
  return (
    <Loaded query={roles}>
      {(rows) => (
        <Card>
          <ul aria-label="Roles" className="divide-y">
            {rows.map((role) => (
              <li key={role.key}>
                <button
                  type="button"
                  aria-current={selected === role.key ? 'true' : undefined}
                  onClick={() => onSelect(role.key)}
                  className={cn(
                    'flex w-full min-w-0 items-center justify-between gap-2 p-3 text-left text-sm hover:bg-primary/5',
                    selected === role.key && 'bg-primary/10',
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <ShieldCheck aria-hidden className="size-4 shrink-0 text-primary" />
                    <span className="min-w-0 break-words">
                      <span className="font-medium">{role.label}</span>
                      <span className="block text-xs text-muted-foreground">
                        {role.members} {role.members === 1 ? 'member' : 'members'}
                      </span>
                    </span>
                  </span>
                  {role.changes > 0 && <Badge tone="warning">{role.changes} changed</Badge>}
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </Loaded>
  );
}

/** Widen or narrow what a role, or one person, may do. Only administrators reach this page. */
export function AccessControl() {
  const { user } = useUser();
  const own = user.assignment.organization?.id ?? '';
  const organizations = useQuery({
    queryKey: ['access-control', 'organizations'],
    queryFn: ({ signal }) => getData<AccessOrganization[]>('/access-control/organizations', signal),
  });
  const [chosen, setChosen] = useState('');
  const [role, setRole] = useState<string | null>(null);
  const [member, setMember] = useState<string | null>(null);
  const organizationId = own || chosen;

  return (
    <div className="grid min-w-0 gap-4">
      <PageTitle
        title="Access control"
        description="Widen or narrow what a role, or one person, may do. Changes take effect at once and are recorded."
      />
      {!own && (
        <Loaded query={organizations}>
          {(list) => (
            <Card className="p-4">
              <SelectMenuField
                label="Organization"
                value={chosen}
                placeholder="Choose an organization"
                options={list.map((item) => ({ value: item.id, label: item.name }))}
                onValueChange={(next) => {
                  setChosen(next);
                  setRole(null);
                  setMember(null);
                }}
              />
            </Card>
          )}
        </Loaded>
      )}
      {!organizationId ? (
        <Card className="p-4">
          <EmptyState title="Choose an organization to begin" />
        </Card>
      ) : (
        <Tabs
          label="Who to change"
          tabs={[
            {
              key: 'roles',
              label: 'By role',
              content: (
                <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[19rem_minmax(0,1fr)]">
                  <RoleList organizationId={organizationId} selected={role} onSelect={setRole} />
                  {role ? (
                    <Editor
                      key={`${organizationId}-${role}`}
                      subject={{ kind: 'ROLE', key: role }}
                      organizationId={organizationId}
                      onSaved={() => undefined}
                    />
                  ) : (
                    <Card className="p-4">
                      <EmptyState
                        icon={ShieldCheck}
                        title="Choose a role"
                        description="Its changes apply to everyone who holds it."
                      />
                    </Card>
                  )}
                </div>
              ),
            },
            {
              key: 'members',
              label: 'By member',
              content: (
                <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[19rem_minmax(0,1fr)]">
                  <ResourceList<AccessMemberEntry>
                    title="Members"
                    headingLevel="h2"
                    path="access-control/members"
                    searchLabel="Search members by name or email"
                    filters={{ organizationId }}
                    renderItem={(row) => (
                      <button
                        type="button"
                        aria-current={member === row.id ? 'true' : undefined}
                        onClick={() => setMember(row.id)}
                        className={cn(
                          'flex w-full min-w-0 items-center justify-between gap-2 text-left text-sm',
                          member === row.id && 'font-medium text-primary',
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <UserRound aria-hidden className="size-4 shrink-0" />
                          <span className="min-w-0 break-words">
                            {row.name}
                            <span className="block text-xs font-normal text-muted-foreground">
                              {row.roles.map((item) => item.label).join(', ')}
                            </span>
                          </span>
                        </span>
                        {row.changes > 0 && <Badge tone="warning">{row.changes}</Badge>}
                      </button>
                    )}
                  />
                  {member ? (
                    <Editor
                      key={`${organizationId}-${member}`}
                      subject={{ kind: 'USER', id: member }}
                      organizationId={organizationId}
                      onSaved={() => undefined}
                    />
                  ) : (
                    <Card className="p-4">
                      <EmptyState
                        icon={UserRound}
                        title="Choose a member"
                        description="Changes apply to this person only, and outweigh their role's."
                      />
                    </Card>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}
    </div>
  );
}
