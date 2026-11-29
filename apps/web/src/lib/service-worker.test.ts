import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { serviceWorkerSource } from './service-worker';

const ORIGIN = 'https://care.example.test';

function load() {
  const handlers: Record<string, (event: never) => void> = {};
  const stored: string[] = [];
  const deleted: string[] = [];
  const shown: [string, { body: string; data: { path: string } }][] = [];
  const cache = {
    addAll: async (paths: string[]) => void stored.push(...paths),
    match: async () => undefined,
    put: async (request: { url: string }) => void stored.push(new URL(request.url).pathname),
  };
  const self = {
    location: new URL(ORIGIN),
    addEventListener: (type: string, handler: (event: never) => void) => {
      handlers[type] = handler;
    },
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn() },
    registration: {
      showNotification: async (title: string, options: (typeof shown)[number][1]) =>
        void shown.push([title, options]),
    },
  };
  const fetch = vi.fn(async () => ({ ok: true, clone: () => ({}) }));
  runInNewContext(serviceWorkerSource('7'), {
    self,
    URL,
    fetch,
    caches: {
      open: async () => cache,
      match: async (path: string) => `cached ${path}`,
      keys: async () => ['carenest-static-6', 'carenest-static-7', 'another-app'],
      delete: async (name: string) => void deleted.push(name),
    },
  });
  /** What the worker answers with, or undefined when it leaves the request to the browser. */
  const request = (path: string, init: { method?: string; mode?: string } = {}) => {
    let answer: Promise<unknown> | undefined;
    handlers.fetch!({
      request: {
        url: new URL(path, ORIGIN).href,
        method: init.method ?? 'GET',
        mode: init.mode ?? 'cors',
      },
      respondWith: (value: Promise<unknown>) => (answer = value),
    } as never);
    return answer;
  };
  const dispatch = async (type: string, event: object) => {
    let waited: Promise<unknown> = Promise.resolve();
    handlers[type]!({ ...event, waitUntil: (v: Promise<unknown>) => (waited = v) } as never);
    await waited;
  };
  return { request, dispatch, fetch, stored, deleted, shown, self };
}

describe('service worker', () => {
  it.each([
    '/api/v1/residents',
    '/api/v1/auth/me',
    '/api/v1/documents/1/download',
    '/nurse/records?_rsc=1',
    '/_next/image?url=x',
    'https://other.example.test/_next/static/a.js',
  ])('never handles or stores %s', (path) => {
    expect(load().request(path)).toBeUndefined();
  });

  it('leaves every change to the network', () => {
    const worker = load();
    expect(worker.request('/_next/static/a.js', { method: 'POST' })).toBeUndefined();
    expect(worker.request('/api/v1/care/records', { method: 'POST' })).toBeUndefined();
  });

  it('stores built files and shows the offline page when a page cannot load', async () => {
    const worker = load();
    await worker.request('/_next/static/chunks/a.js');
    expect(worker.stored).toEqual(['/_next/static/chunks/a.js']);
    await worker.request('/nurse/records', { mode: 'navigate' });
    expect(worker.stored).not.toContain('/nurse/records');
    worker.fetch.mockRejectedValueOnce(new Error('offline'));
    await expect(worker.request('/nurse', { mode: 'navigate' })).resolves.toBe(
      'cached /offline.html',
    );
  });

  it('removes only its own earlier caches, and waits to be chosen', async () => {
    const worker = load();
    await worker.dispatch('install', {});
    expect(worker.self.skipWaiting).not.toHaveBeenCalled();
    await worker.dispatch('activate', {});
    expect(worker.deleted).toEqual(['carenest-static-6']);
    await worker.dispatch('message', { data: { type: 'SKIP_WAITING' } });
    expect(worker.self.skipWaiting).toHaveBeenCalled();
  });

  it.each(['//evil.example.test', 'https://evil.example.test', 42])(
    'opens nothing outside the application: %s',
    async (path) => {
      const worker = load();
      await worker.dispatch('push', { data: { json: () => ({ path }) } });
      expect(worker.shown[0]![1].data.path).toBe('/');
    },
  );
});
