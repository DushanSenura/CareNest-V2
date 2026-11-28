import { APP } from '@carenest/constants';
import { Card, CardContent, CardHeader } from '@carenest/ui';
import type { ReactNode } from 'react';
import { CareNestMark } from '@/components/auth/login-brand';
import { ThemeSwitcher } from '@/components/navigation/theme-switcher';
import { PageEntrance } from './page-entrance';

export function Brand() {
  return (
    <div className="flex items-center gap-3">
      <span className="flex size-11 items-center justify-center rounded-xl bg-primary text-primary-foreground">
        <CareNestMark className="h-7 w-auto" />
      </span>
      <div>
        <p className="text-lg font-semibold">{APP.name}</p>
        <p className="text-xs text-muted-foreground">by {APP.developer}</p>
      </div>
    </div>
  );
}

/** Centred card used by the password recovery and verification pages. */
export function AuthLayout({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-4 py-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Brand />
        <ThemeSwitcher />
      </header>
      <main className="grid flex-1 content-center gap-4">
        <PageEntrance>
          <Card>
            <CardHeader>
              <h1 className="text-xl font-semibold">{title}</h1>
              {description && <p className="text-sm text-muted-foreground">{description}</p>}
            </CardHeader>
            <CardContent>{children}</CardContent>
          </Card>
        </PageEntrance>
      </main>
    </div>
  );
}
