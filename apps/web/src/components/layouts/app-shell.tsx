'use client';

import * as Drawer from '@radix-ui/react-dialog';
import { EmergencyBanner } from '@/features/incidents/emergencies';
import { cn } from '@carenest/ui';
import { Ellipsis, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import { SidebarContent } from '@/components/navigation/sidebar';
import { ThemeSwitcher } from '@/components/navigation/theme-switcher';
import { TopBar } from '@/components/navigation/top-bar';
import { useUser } from '@/features/auth/session';
import { bottomNavigation } from '@/features/navigation/config';
import { OfflineDrafts } from '@/features/offline/offline';
import { OfflineBanner } from '@/features/pwa/pwa';
import { ContextDialog } from '@/features/navigation/context-dialog';
import { GlobalSearch } from '@/features/navigation/global-search';
import { NoticeBanner } from '@/features/platform/notice-banner';
import { useShell } from '@/stores/shell';
import { PageEntrance } from './page-entrance';

function BottomBar({ onMore }: { onMore: () => void }) {
  const { user, href } = useUser();
  const pathname = usePathname();
  const item =
    'flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 px-1 text-center text-[0.6875rem] leading-tight font-medium';
  return (
    <nav
      aria-label="Quick navigation"
      className="fixed inset-x-0 bottom-0 z-30 flex border-t bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden"
    >
      {bottomNavigation(user.assignment.role, user.permissions).map(
        ({ label, shortLabel, segment, icon: Icon }) => {
          const active = href(segment) === pathname;
          return (
            <Link
              key={segment}
              href={href(segment)}
              aria-current={active ? 'page' : undefined}
              className={cn(item, active ? 'text-primary' : 'text-muted-foreground')}
            >
              <Icon aria-hidden className="size-5" />
              {shortLabel ?? label}
            </Link>
          );
        },
      )}
      <button type="button" onClick={onMore} className={cn(item, 'text-muted-foreground')}>
        <Ellipsis aria-hidden className="size-5" />
        More
      </button>
    </nav>
  );
}

/** Desktop sidebar and top bar; on phones and tablets a drawer and a bottom bar. */
export function AppShell({ children }: { children: ReactNode }) {
  const collapsed = useShell((state) => state.collapsed);
  const [drawer, setDrawer] = useState(false);
  const [searching, setSearching] = useState(false);
  const [switching, setSwitching] = useState(false);
  const pathname = usePathname();

  useEffect(() => void useShell.persist.rehydrate(), []);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearching(true);
      }
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);

  const openContext = () => {
    setDrawer(false);
    setSwitching(true);
  };

  return (
    <div className="min-h-dvh lg:flex">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-surface focus:px-4 focus:py-2"
      >
        Skip to content
      </a>
      <aside
        aria-label="Sidebar"
        className={cn(
          'sticky top-0 hidden h-dvh shrink-0 transition-[width] duration-250 ease-out lg:block print:hidden',
          collapsed ? 'w-[4.5rem]' : 'w-[17rem]',
        )}
      >
        <SidebarContent collapsed={collapsed} onSwitchContext={openContext} />
      </aside>

      <Drawer.Root open={drawer} onOpenChange={setDrawer}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-40 bg-black/50 lg:hidden" />
          <Drawer.Content
            aria-describedby={undefined}
            className="fixed inset-y-0 left-0 z-50 flex w-[min(19rem,86vw)] flex-col bg-sidebar pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] shadow-2xl data-[state=open]:animate-[drawer-in_250ms_ease-out] lg:hidden"
          >
            <Drawer.Title className="sr-only">Navigation</Drawer.Title>
            <Drawer.Close
              aria-label="Close navigation"
              className="absolute top-[max(0.5rem,env(safe-area-inset-top))] right-2 z-10 flex size-11 items-center justify-center rounded-md text-white hover:bg-white/10"
            >
              <X aria-hidden className="size-5" />
            </Drawer.Close>
            <div className="min-h-0 flex-1">
              <SidebarContent onNavigate={() => setDrawer(false)} onSwitchContext={openContext} />
            </div>
            <div className="flex justify-center border-t border-white/15 bg-sidebar-end p-2 md:hidden">
              <ThemeSwitcher compact />
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>

      <div className="min-w-0 flex-1">
        <TopBar
          onOpenNavigation={() => setDrawer(true)}
          onSearch={() => setSearching(true)}
          onSwitchContext={openContext}
        />
        <main
          id="content"
          tabIndex={-1}
          className="mx-auto w-full max-w-[100rem] px-4 py-4 pr-[max(1rem,env(safe-area-inset-right))] pb-[calc(5.5rem+env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] sm:px-5 sm:py-5 lg:pb-6"
        >
          <OfflineBanner />
          <OfflineDrafts />
          <NoticeBanner />
          <EmergencyBanner />
          <PageEntrance key={pathname}>{children}</PageEntrance>
        </main>
      </div>

      <BottomBar onMore={() => setDrawer(true)} />
      {searching && <GlobalSearch onClose={() => setSearching(false)} />}
      {switching && <ContextDialog onClose={() => setSwitching(false)} />}
    </div>
  );
}
