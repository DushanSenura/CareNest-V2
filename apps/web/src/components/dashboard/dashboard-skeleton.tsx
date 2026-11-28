import { Skeleton } from '@carenest/ui';

/** Holds the shape of the dashboard while the figures load. */
export function DashboardSkeleton() {
  return (
    <div className="@container grid gap-4" aria-busy="true" aria-label="Loading the dashboard">
      <div className="grid gap-4 @sm:grid-cols-2 @4xl:grid-cols-4">
        {[1, 2, 3, 4].map((card) => (
          <Skeleton key={card} className="h-28 rounded-xl" />
        ))}
      </div>
      <div className="grid gap-4 @5xl:grid-cols-12">
        <Skeleton className="h-80 rounded-xl @5xl:col-span-6" />
        <Skeleton className="h-80 rounded-xl @5xl:col-span-3" />
        <Skeleton className="h-80 rounded-xl @5xl:col-span-3" />
      </div>
    </div>
  );
}
