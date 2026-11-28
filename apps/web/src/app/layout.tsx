import '@fontsource-variable/inter';
import './globals.css';
import { APP } from '@carenest/constants';
import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { AppProviders } from '@/providers/app-providers';

export const metadata: Metadata = {
  title: { default: APP.fullName, template: `%s · ${APP.name}` },
  description: APP.description,
  applicationName: APP.name,
  authors: [{ name: APP.developer }],
  // An internal healthcare system should not be indexed.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f5f8fa' },
    { media: '(prefers-color-scheme: dark)', color: '#0b1120' },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Reading the request makes pages render per request, as the CSP nonce requires.
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-dvh font-sans">
        <AppProviders nonce={nonce}>{children}</AppProviders>
      </body>
    </html>
  );
}
