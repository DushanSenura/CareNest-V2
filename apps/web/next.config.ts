import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import type { NextConfig } from 'next';

/** Reads only the one value the web app needs from the repository `.env`. */
function apiInternalUrl(): string {
  const file = join(process.cwd(), '../../.env');
  const fromFile = existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {};
  return process.env.API_INTERNAL_URL ?? fromFile.API_INTERNAL_URL ?? 'http://127.0.0.1:4000';
}

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'no-referrer' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  ...(process.env.NODE_ENV === 'production'
    ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }]
    : []),
];

const config: NextConfig = {
  // Browser tests build into their own directory so they never disturb a running `pnpm dev`.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  typescript: { tsconfigPath: process.env.NEXT_DIST_DIR ? 'tsconfig.e2e.json' : 'tsconfig.json' },
  images: { formats: ['image/avif', 'image/webp'], qualities: [75, 85] },
  // A self-contained server for container images; local builds are served by `next start`.
  ...(process.env.NEXT_OUTPUT === 'standalone'
    ? { output: 'standalone' as const, outputFileTracingRoot: join(process.cwd(), '../..') }
    : {}),
  poweredByHeader: false,
  // Changes with every build, so browsers notice a new version.
  env: { NEXT_PUBLIC_BUILD_ID: process.env.BUILD_ID || new Date().toISOString() },
  // The floating development badge covers the sidebar footer. Errors are still reported.
  devIndicators: false,
  reactStrictMode: true,
  transpilePackages: ['@carenest/ui'],
  // There is no landing page: the application starts at sign-in.
  async redirects() {
    return [{ source: '/', destination: '/login', permanent: false }];
  },
  // The browser talks to one origin; Next forwards API calls so session cookies stay first-party.
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${apiInternalUrl()}/api/:path*` }];
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default config;
