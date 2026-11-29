'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'motion/react';
import { ThemeProvider } from 'next-themes';
import { type ReactNode, useState } from 'react';
import { Toaster } from 'sonner';
import { ServiceWorkerRegistration } from '@/features/pwa/pwa';

export function AppProviders({ children, nonce }: { children: ReactNode; nonce?: string }) {
  // One cache per browser session, held in memory only: nothing sensitive is persisted.
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 15_000 } } }),
  );

  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      nonce={nonce}
    >
      <QueryClientProvider client={queryClient}>
        <MotionConfig reducedMotion="user" nonce={nonce}>
          {children}
          <ServiceWorkerRegistration />
          {/* Below the header, so a message never covers the menu or account buttons. */}
          <Toaster
            position="top-center"
            richColors
            closeButton
            offset={{ top: 'calc(4.5rem + env(safe-area-inset-top))' }}
            mobileOffset={{ top: 'calc(4.5rem + env(safe-area-inset-top))' }}
          />
        </MotionConfig>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
