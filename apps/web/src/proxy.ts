import { type NextRequest, NextResponse } from 'next/server';
import { contentSecurityPolicy } from '@/lib/csp';

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  // `next start` on plain http://localhost must not be told to upgrade to HTTPS.
  const insecureLocal =
    request.nextUrl.protocol === 'http:' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(request.nextUrl.hostname);
  let policy = contentSecurityPolicy(nonce, process.env.NODE_ENV === 'development');
  if (insecureLocal) policy = policy.replace('; upgrade-insecure-requests', '');

  // Next.js reads the nonce from the request's CSP header and applies it to its scripts.
  const headers = new Headers(request.headers);
  headers.set('x-nonce', nonce);
  headers.set('content-security-policy', policy);

  const response = NextResponse.next({ request: { headers } });
  response.headers.set('content-security-policy', policy);
  return response;
}

export const config = {
  matcher: [
    {
      source:
        '/((?!api|_next/static|_next/image|icons/|offline.html|sw.js|manifest.webmanifest).*)',
      missing: [{ type: 'header', key: 'next-router-prefetch' }],
    },
  ],
};
