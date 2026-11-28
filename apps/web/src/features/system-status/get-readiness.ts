import { ApiError, type ApiClient } from '@carenest/api-client';
import type { ReadinessReport } from '@carenest/types';

function isReport(value: unknown): value is ReadinessReport {
  return typeof value === 'object' && value !== null && 'dependencies' in value;
}

/** A 503 that carries a dependency report is a valid answer, not a request failure. */
export async function getReadiness(client: ApiClient, signal?: AbortSignal) {
  try {
    return (await client.request<ReadinessReport>('/health/ready', { signal })).data;
  } catch (error) {
    if (error instanceof ApiError && error.status === 503 && isReport(error.details)) {
      return error.details;
    }
    throw error;
  }
}
