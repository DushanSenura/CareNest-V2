'use client';

import {
  Button,
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  MenuTrigger,
} from '@carenest/ui';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronRight,
  LogOut,
  Menu as MenuIcon,
  PanelLeft,
  Plus,
  Search,
  UserRound,
  Wifi,
  WifiOff,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { toast } from 'sonner';
import { ThemeSwitcher } from '@/components/navigation/theme-switcher';
import { useSignOut, useUser } from '@/features/auth/session';
import { NotificationBell } from '@/features/communication/notifications';
import { useOnline } from '@/features/auth/use-online';
import { isWithin, pagesFor, roleLabel, TEST_ROLES } from '@/features/navigation/config';
import { useQuickActions } from '@/features/navigation/quick-actions';
import { errorMessage } from '@/lib/api';
import { useShell } from '@/stores/shell';

function Breadcrumbs() {
  const { user, href } = useUser();
  const pathname = usePathname();
  const page = [...pagesFor(user.permissions), TEST_ROLES].find((item) =>
    isWithin(pathname, href(item.segment), item.segment),
  );
  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex items-center gap-1.5 text-sm">
        <li className="hidden shrink-0 sm:block">
          <Link href={href()} className="text-muted-foreground hover:underline">
            {roleLabel(user.assignment.role)}
          </Link>
        </li>
        <li aria-hidden className="hidden sm:block">
          <ChevronRight className="size-4 text-muted-foreground" />
        </li>
        <li aria-current="page" className="truncate font-medium">
          {page?.label ?? 'Page'}
        </li>
      </ol>
    </nav>
  );
}

function ConnectionState() {
  const online = useOnline();
  const Icon = online ? Wifi : WifiOff;
  return (
    <p
      role="status"
      title={online ? 'Online' : 'Offline'}
      className={
        online
          ? 'hidden items-center text-success md:flex'
          : 'flex items-center gap-1.5 rounded-full border border-danger/50 bg-danger/10 px-2.5 py-1 text-xs font-medium text-danger'
      }
    >
      <Icon aria-hidden className="size-4" />
      <span className={online ? 'sr-only' : undefined}>{online ? 'Online' : 'Offline'}</span>
    </p>
  );
}

function QuickActionsMenu() {
  const actions = useQuickActions();
  if (actions.length === 0) return null;
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button variant="secondary" size="icon" aria-label="Quick actions">
          <Plus aria-hidden />
        </Button>
      </MenuTrigger>
      <MenuContent align="end">
        {actions.map((action) => (
          <MenuItem key={action.label} asChild>
            <Link href={action.href}>
              <action.icon aria-hidden />
              {action.label}
            </Link>
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}

function AccountMenu({ onSwitchContext }: { onSwitchContext: () => void }) {
  const { user, href } = useUser();
  const signOut = useSignOut();
  const initials = `${user.firstName[0] ?? ''}${user.lastName[0] ?? ''}`.toUpperCase();
  const place = user.context.branch?.name ?? user.context.facility?.name;
  return (
    <Menu>
      <MenuTrigger className="group flex shrink-0 items-center gap-2 rounded-full text-left xl:rounded-lg xl:py-1 xl:pr-2 xl:pl-1 xl:hover:bg-primary/10">
        <span className="flex size-10 items-center justify-center rounded-full bg-brand-solid text-sm font-semibold text-white ring-2 ring-primary/20 pointer-coarse:size-11">
          {initials}
        </span>
        <span className="hidden max-w-40 leading-tight xl:block">
          <span className="block truncate text-sm font-semibold">
            {user.firstName} {user.lastName}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {roleLabel(user.assignment.role)}
          </span>
        </span>
        <ChevronDown aria-hidden className="hidden size-4 text-muted-foreground xl:block" />
        {/* Part of the name, so it always begins with what is visible. */}
        <span className="sr-only">– Account menu</span>
      </MenuTrigger>
      <MenuContent align="end" className="w-64">
        <MenuLabel>
          <span className="block text-sm font-medium text-foreground">
            {user.firstName} {user.lastName}
          </span>
          <span className="block break-all">{user.email}</span>
          <span className="mt-1 block">
            {[roleLabel(user.assignment.role), place].filter(Boolean).join(' · ')}
          </span>
        </MenuLabel>
        <MenuSeparator />
        <MenuItem asChild>
          <Link href={href('account')}>
            <UserRound aria-hidden />
            Profile and security
          </Link>
        </MenuItem>
        <MenuItem onSelect={onSwitchContext}>
          <ArrowLeftRight aria-hidden />
          Role and location
        </MenuItem>
        <MenuSeparator />
        <MenuItem
          onSelect={() =>
            void signOut().catch((error: unknown) =>
              toast.error(`Sign-out was not confirmed. ${errorMessage(error)}`),
            )
          }
        >
          <LogOut aria-hidden />
          Sign out
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}

export function TopBar({
  onOpenNavigation,
  onSearch,
  onSwitchContext,
}: {
  onOpenNavigation: () => void;
  onSearch: () => void;
  onSwitchContext: () => void;
}) {
  const collapsed = useShell((state) => state.collapsed);
  const toggleSidebar = useShell((state) => state.toggleSidebar);

  return (
    <header className="sticky top-0 z-30 border-b bg-surface/80 pt-[env(safe-area-inset-top)] shadow-card backdrop-blur-md supports-not-[backdrop-filter:blur(0)]:bg-surface print:hidden">
      <div className="flex h-16 items-center gap-1.5 px-3 sm:gap-2 sm:px-5">
        <Button
          variant="ghost"
          size="icon"
          className="lg:hidden"
          aria-label="Open navigation"
          onClick={onOpenNavigation}
        >
          <MenuIcon aria-hidden />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="hidden lg:inline-flex"
          aria-label="Collapse sidebar"
          aria-pressed={collapsed}
          onClick={toggleSidebar}
        >
          <PanelLeft aria-hidden />
        </Button>
        <div className="min-w-0 flex-1">
          <Breadcrumbs />
        </div>

        <Button
          variant="secondary"
          className="hidden w-64 justify-between rounded-full bg-surface/70 text-muted-foreground xl:flex"
          onClick={onSearch}
        >
          <span className="flex items-center gap-2">
            <Search aria-hidden />
            Search
          </span>
          <kbd aria-hidden className="rounded border px-1.5 text-xs">
            Ctrl K
          </kbd>
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="xl:hidden"
          aria-label="Search"
          onClick={onSearch}
        >
          <Search aria-hidden />
        </Button>
        <QuickActionsMenu />
        <ConnectionState />
        <NotificationBell />
        <div className="hidden md:block">
          <ThemeSwitcher compact />
        </div>
        <AccountMenu onSwitchContext={onSwitchContext} />
      </div>
    </header>
  );
}
