'use client';

import { APP } from '@carenest/constants';
import { cn, Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger, Tooltip } from '@carenest/ui';
import { Building2, ChevronDown, ChevronsUpDown } from 'lucide-react';
import { motion } from 'motion/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { CareNestMark } from '@/components/auth/login-brand';
import { useUser } from '@/features/auth/session';
import {
  HOME,
  isWithin,
  type NavGroup,
  type NavItem,
  navigationFor,
  roleLabel,
} from '@/features/navigation/config';
import { placeOf } from '@/features/navigation/context-dialog';
import { useShell } from '@/stores/shell';

const itemClasses =
  'relative flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium text-sidebar-muted transition-colors duration-150 hover:bg-white/10 hover:text-sidebar-foreground focus-visible:outline-white pointer-coarse:min-h-11';

function useIsActive() {
  const { href } = useUser();
  const pathname = usePathname();
  return (item: NavItem) => isWithin(pathname, href(item.segment), item.segment);
}

function NavLink({
  item,
  collapsed = false,
  nested = false,
  onNavigate,
}: {
  item: NavItem;
  collapsed?: boolean;
  nested?: boolean;
  onNavigate?: () => void;
}) {
  const { href } = useUser();
  const active = useIsActive()(item);
  const Icon = item.icon;
  const link = (
    <Link
      href={href(item.segment)}
      aria-current={active ? 'page' : undefined}
      aria-label={collapsed ? item.label : undefined}
      onClick={onNavigate}
      className={cn(
        itemClasses,
        nested && 'min-h-9 text-[0.8125rem]',
        collapsed && 'justify-center px-0',
        active && 'text-white',
      )}
    >
      {active && (
        <motion.span
          aria-hidden
          layoutId={collapsed ? 'nav-active-rail' : 'nav-active'}
          className="absolute inset-0 rounded-lg bg-sidebar-active shadow-md before:absolute before:inset-y-2 before:left-0 before:w-1 before:rounded-r before:bg-brand-soft dark:before:bg-white/70"
          transition={{ duration: 0.22, ease: 'easeOut' }}
        />
      )}
      <Icon aria-hidden className={cn('relative shrink-0', nested ? 'size-4' : 'size-5')} />
      {!collapsed && <span className="relative truncate">{item.label}</span>}
    </Link>
  );
  return collapsed ? <Tooltip label={item.label}>{link}</Tooltip> : link;
}

function ExpandedGroup({ group, onNavigate }: { group: NavGroup; onNavigate?: () => void }) {
  const pathname = usePathname();
  const isActive = useIsActive();
  const active = group.items.some(isActive);
  const preferred = useShell((state) => state.openGroups.includes(group.label));
  const toggle = useShell((state) => state.toggleGroup);
  // The current page's group opens by itself; closing it lasts until the page changes.
  const [closedOn, setClosedOn] = useState<string | null>(null);
  const open = active ? closedOn !== pathname : preferred;
  const id = `nav-${group.label.replace(/\W+/g, '-').toLowerCase()}`;
  const Icon = group.icon;

  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          if (!active) return toggle(group.label);
          setClosedOn(open ? pathname : null);
          // Keep the preference in step, so leaving the page does not undo the choice.
          if (preferred === open) toggle(group.label);
        }}
        className={cn(itemClasses, 'w-full', active && 'text-white')}
      >
        <Icon aria-hidden className="size-5 shrink-0" />
        <span className="flex-1 truncate text-left">{group.label}</span>
        <ChevronDown
          aria-hidden
          className={cn('size-4 transition-transform duration-200', !open && '-rotate-90')}
        />
      </button>
      <div
        id={id}
        className={cn(
          'grid transition-[grid-template-rows,visibility] duration-200 ease-out',
          open ? 'grid-rows-[1fr]' : 'invisible grid-rows-[0fr]',
        )}
      >
        <div className="overflow-hidden">
          <ul className="my-0.5 ml-5 grid gap-0.5 border-l border-white/15 pl-2">
            {group.items.map((item) => (
              <li key={item.segment}>
                <NavLink item={item} nested onNavigate={onNavigate} />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </li>
  );
}

/** In the narrow rail a group with several pages opens as a menu. */
function RailGroup({ group }: { group: NavGroup }) {
  const { href } = useUser();
  const active = group.items.some(useIsActive());
  const Icon = group.icon;
  return (
    <li>
      <Menu>
        <MenuTrigger
          aria-label={group.label}
          title={group.label}
          className={cn(
            itemClasses,
            'w-full justify-center px-0',
            active && 'bg-sidebar-active text-white',
          )}
        >
          <Icon aria-hidden className="size-5" />
        </MenuTrigger>
        <MenuContent side="right" align="start">
          <MenuLabel>{group.label}</MenuLabel>
          {group.items.map((item) => (
            <MenuItem key={item.segment} asChild>
              <Link href={href(item.segment)}>
                <item.icon aria-hidden />
                {item.label}
              </Link>
            </MenuItem>
          ))}
        </MenuContent>
      </Menu>
    </li>
  );
}

function Waves() {
  return (
    <svg
      aria-hidden
      focusable="false"
      viewBox="0 0 280 48"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-x-0 bottom-0 h-12 w-full text-white/[0.07]"
    >
      <path d="M0 26C52 4 104 46 168 28c44-12 80-14 112 2v18H0Z" fill="currentColor" />
      <path d="M0 40c64-22 116 10 178-4 42-10 74-4 102 6v6H0Z" fill="currentColor" />
    </svg>
  );
}

/** Branding and footer stay put; only the navigation between them scrolls, and only if needed. */
export function SidebarContent({
  collapsed = false,
  onNavigate,
  onSwitchContext,
}: {
  collapsed?: boolean;
  onNavigate?: () => void;
  onSwitchContext: () => void;
}) {
  const { user } = useUser();
  const groups = navigationFor(user.permissions, user.assignment.role);
  const place = user.context.branch?.name ?? user.context.facility?.name;

  return (
    <div className="flex h-full flex-col bg-linear-to-b from-sidebar to-sidebar-end text-sidebar-foreground">
      <div
        className={cn(
          'flex h-16 shrink-0 items-center gap-3 border-b border-white/10 px-4',
          collapsed && 'justify-center px-2',
        )}
      >
        {user.brand?.logo ? (
          // Served by the API under the session, which the image optimiser cannot fetch.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/api/v1/organization-settings/logo?v=${user.brand.logo}`}
            alt=""
            className="size-11 shrink-0 rounded-md bg-white object-contain"
          />
        ) : (
          <CareNestMark className="h-11 w-auto shrink-0" />
        )}
        {!collapsed && (
          <div className="min-w-0 leading-tight">
            <p className="text-lg font-bold">{APP.name}</p>
            <p className="truncate text-xs text-sidebar-muted">
              {user.brand?.name ?? 'Senior Residence Management'}
            </p>
          </div>
        )}
      </div>

      <nav
        aria-label="Main"
        className="scrollbar-sidebar min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3"
      >
        <ul className="grid gap-1">
          <li>
            <NavLink item={HOME} collapsed={collapsed} onNavigate={onNavigate} />
          </li>
          {groups.map((group) => {
            const [only] = group.items;
            if (group.items.length === 1 && only) {
              return (
                <li key={group.label}>
                  <NavLink item={only} collapsed={collapsed} onNavigate={onNavigate} />
                </li>
              );
            }
            return collapsed ? (
              <RailGroup key={group.label} group={group} />
            ) : (
              <ExpandedGroup key={group.label} group={group} onNavigate={onNavigate} />
            );
          })}
        </ul>
      </nav>

      <div className="relative shrink-0 border-t border-white/10 p-3">
        {!collapsed && <Waves />}
        <button
          type="button"
          onClick={onSwitchContext}
          title="Change role or location"
          className={cn(
            'relative flex min-h-12 w-full items-center gap-2.5 rounded-lg border border-white/15 bg-white/5 px-2.5 text-left transition-colors hover:bg-white/10 focus-visible:outline-white',
            collapsed && 'justify-center px-0',
          )}
        >
          <Building2 aria-hidden className="size-5 shrink-0" />
          {!collapsed && (
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-sm font-medium">
                {place ?? placeOf(user.assignment)}
              </span>
              <span className="block truncate text-xs text-sidebar-muted">
                {roleLabel(user.assignment.role)}
              </span>
            </span>
          )}
          <span className="sr-only">Change role or location</span>
          {!collapsed && <ChevronsUpDown aria-hidden className="size-4 shrink-0" />}
        </button>
        {!collapsed && (
          <p className="relative mt-2 text-center text-[0.6875rem] text-sidebar-muted">
            Version {APP.version} · {APP.developer}
          </p>
        )}
      </div>
    </div>
  );
}
