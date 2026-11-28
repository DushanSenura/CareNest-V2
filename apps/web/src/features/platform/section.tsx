'use client';

import { Card, CardContent, CardHeader, CardTitle, cn, ErrorState, Skeleton } from '@carenest/ui';
import type { UseQueryResult } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { errorMessage } from '@/lib/api';

export function Panel({
  title,
  action,
  className,
  children,
}: {
  title: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Card className={cn('flex min-w-0 flex-col', className)}>
      <CardHeader className="flex min-h-14 flex-row flex-wrap items-center justify-between gap-2 px-4 pt-3 pb-2">
        <CardTitle>{title}</CardTitle>
        {action}
      </CardHeader>
      <CardContent className="flex-1 px-4 pb-4">{children}</CardContent>
    </Card>
  );
}

/** The header link of a panel, with a comfortable touch target. */
export function PanelLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="-my-2 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline"
    >
      {children}
      <ArrowRight aria-hidden className="size-4" />
    </Link>
  );
}

export function PageTitle({ title, description }: { title: string; description?: string }) {
  return (
    <div>
      <h1 className="text-2xl font-semibold">{title}</h1>
      {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
    </div>
  );
}

/** Loading and failure handling shared by single-resource panels. */
export function Loaded<T>({
  query,
  pending = <Skeleton className="h-40" />,
  children,
}: {
  query: UseQueryResult<T>;
  pending?: ReactNode;
  children: (data: T) => ReactNode;
}) {
  if (query.isPending) return pending;
  if (query.error) {
    return (
      <ErrorState
        title="Could not load this information"
        description={errorMessage(query.error)}
        onRetry={() => query.refetch()}
        retrying={query.isFetching}
      />
    );
  }
  return children(query.data);
}
