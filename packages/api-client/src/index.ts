import type { ApiResponse, ApiSuccess } from '@carenest/types';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: string,
    /** HTTP status, or 0 when no response was received. */
    readonly status: number,
    readonly details?: unknown,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiClientOptions {
  baseUrl: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
  /** Sees every response that reached the client, e.g. to read session headers. */
  onResponse?: (response: Response) => void;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

function isApiResponse<T>(value: unknown): value is ApiResponse<T> {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  if (candidate.success === true) return 'data' in candidate;
  return candidate.success === false && typeof candidate.error === 'object' && !!candidate.error;
}

export function createApiClient({ baseUrl, timeoutMs = 15_000, ...options }: ApiClientOptions) {
  async function request<T>(path: string, init: RequestOptions = {}): Promise<ApiSuccess<T>> {
    // A file upload sends its own content type, with the boundary the browser chooses.
    const upload = typeof FormData !== 'undefined' && init.body instanceof FormData;
    const timeout = AbortSignal.timeout(upload ? timeoutMs * 4 : timeoutMs);
    const doFetch = options.fetch ?? fetch;
    let response: Response;
    try {
      response = await doFetch(`${baseUrl}${path}`, {
        method: init.method ?? 'GET',
        // Session cookies are HTTP-only; the browser attaches them itself.
        credentials: 'include',
        cache: 'no-store',
        headers: {
          accept: 'application/json',
          ...(init.body === undefined || upload ? {} : { 'content-type': 'application/json' }),
          ...init.headers,
        },
        body: upload
          ? (init.body as FormData)
          : init.body === undefined
            ? undefined
            : JSON.stringify(init.body),
        signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
      });
    } catch (cause) {
      if (init.signal?.aborted) throw cause;
      // A mutation that fails here may or may not have reached the server.
      throw new ApiError(
        'No response from the server. The operation has not been confirmed.',
        'NETWORK_ERROR',
        0,
      );
    }

    options.onResponse?.(response);
    const payload: unknown = await response.json().catch(() => undefined);
    if (!isApiResponse<T>(payload)) {
      // A proxy answers in its own words when the API is stopped or restarting.
      throw new ApiError(
        response.status >= 500
          ? 'The server is not available right now. The operation has not been confirmed.'
          : 'Unexpected response from the server.',
        'INVALID_RESPONSE',
        response.status,
      );
    }
    if (!payload.success) {
      const { code, message, details } = payload.error;
      throw new ApiError(message, code, response.status, details, payload.meta?.requestId);
    }
    return payload;
  }

  return { request };
}

export type ApiClient = ReturnType<typeof createApiClient>;
