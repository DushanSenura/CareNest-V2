import { API_BASE_PATH } from '@carenest/constants';
import { createSessionClient } from './session-client';

/** Same-origin client; see the rewrite in `next.config.ts`. */
export const api = createSessionClient({ baseUrl: API_BASE_PATH });

export async function getData<T>(path: string, signal?: AbortSignal): Promise<T> {
  return (await api.request<T>(path, { signal })).data;
}

export async function send<T>(
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
  headers?: Record<string, string>,
): Promise<T> {
  return (await api.request<T>(path, { method, body, headers })).data;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}
