'use client';

import { ErrorState } from '@carenest/ui';

export default function RouteError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="flex min-h-dvh items-center justify-center">
      <ErrorState
        title="Something went wrong"
        description="The page could not be displayed. Any unsaved action has not been confirmed."
        onRetry={reset}
      />
    </main>
  );
}
