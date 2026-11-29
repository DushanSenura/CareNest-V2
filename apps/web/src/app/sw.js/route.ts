import { serviceWorkerSource } from '@/lib/service-worker';

export function GET() {
  return new Response(serviceWorkerSource(process.env.NEXT_PUBLIC_BUILD_ID ?? 'dev'), {
    headers: {
      'content-type': 'text/javascript; charset=utf-8',
      // The browser must always ask whether there is a newer one.
      'cache-control': 'no-cache',
    },
  });
}
