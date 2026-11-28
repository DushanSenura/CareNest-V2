import { ApiError, createApiClient, type RequestOptions } from '@carenest/api-client';
import { AUTH_COOKIES, CSRF_HEADER } from '@carenest/constants';
import type { ApiSuccess } from '@carenest/types';

export interface SessionClientOptions {
  baseUrl: string;
  fetch?: typeof fetch;
  readCookie?: (name: string) => string | undefined;
  /** Serializes refreshes across browser tabs. */
  lock?: <T>(work: () => Promise<T>) => Promise<T>;
  wait?: (ms: number) => Promise<void>;
}

function browserCookie(name: string): string | undefined {
  return document.cookie
    .split('; ')
    .find((entry) => entry.startsWith(`${name}=`))
    ?.slice(name.length + 1);
}

function browserLock<T>(work: () => Promise<T>): Promise<T> {
  if (typeof navigator === 'undefined' || !navigator.locks) return work();
  return navigator.locks.request('carenest.session-refresh', work) as Promise<T>;
}

/**
 * Adds the CSRF header and renews an expired access token. A request refused with 401 was not
 * executed, so repeating it once after renewal is safe, including mutations.
 */
export function createSessionClient({
  readCookie = browserCookie,
  lock = browserLock,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  ...options
}: SessionClientOptions) {
  let expiresAt: number | null = null;
  const listeners = new Set<() => void>();
  const setExpiry = (value: number | null) => {
    if (value === expiresAt) return;
    expiresAt = value;
    listeners.forEach((listener) => listener());
  };

  const client = createApiClient({
    ...options,
    onResponse: (response) => {
      const header = response.headers.get('x-session-expires');
      if (header) setExpiry(Date.parse(header));
    },
  });

  function send<T>(path: string, init: RequestOptions): Promise<ApiSuccess<T>> {
    const csrf = readCookie(AUTH_COOKIES.csrf);
    return client.request<T>(path, {
      ...init,
      headers: { ...init.headers, ...(csrf ? { [CSRF_HEADER]: csrf } : {}) },
    });
  }

  let refreshing: Promise<void> | null = null;
  function refresh(): Promise<void> {
    refreshing ??= lock(async () => {
      try {
        await send('/auth/refresh', { method: 'POST' });
      } catch (error) {
        if (!(error instanceof ApiError && error.code === 'REFRESH_IN_PROGRESS')) throw error;
        // Another tab won the race; give its new cookies a moment to arrive.
        await wait(500);
      }
    }).finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  async function request<T>(path: string, init: RequestOptions = {}): Promise<ApiSuccess<T>> {
    try {
      return await send<T>(path, init);
    } catch (error) {
      const expired = error instanceof ApiError && error.code === 'UNAUTHENTICATED';
      if (!expired || !readCookie(AUTH_COOKIES.csrf)) throw error;
      try {
        await refresh();
      } catch {
        setExpiry(null);
        throw error;
      }
      return send<T>(path, init);
    }
  }

  return {
    request,
    /** Idle expiry of the current session, as last reported by the server. */
    sessionExpiry: {
      get: () => expiresAt,
      clear: () => setExpiry(null),
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
  };
}
