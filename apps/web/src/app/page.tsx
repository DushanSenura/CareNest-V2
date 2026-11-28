import { APP } from '@carenest/constants';
import { Button } from '@carenest/ui';
import Link from 'next/link';
import { Brand } from '@/components/layouts/auth-layout';
import { PageEntrance } from '@/components/layouts/page-entrance';
import { ThemeSwitcher } from '@/components/navigation/theme-switcher';
import { SystemStatus } from '@/features/system-status/system-status';

export default function HomePage() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-8 px-[max(1rem,env(safe-area-inset-left))] py-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <Brand />
        <ThemeSwitcher />
      </header>

      <main className="flex-1">
        <PageEntrance>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Senior Residence Management System
          </h1>
          <p className="mt-2 mb-4 max-w-prose text-muted-foreground">
            Sign in to manage your account, facilities and staff access.
          </p>
          <Button asChild className="mb-6">
            <Link href="/login">Sign in</Link>
          </Button>
          <SystemStatus />
        </PageEntrance>
      </main>

      <footer className="text-xs text-muted-foreground">
        {APP.name} version {APP.version}
      </footer>
    </div>
  );
}
