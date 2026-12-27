export * from './alerts.js';
export * from './identity.js';
export * from './platform.js';

export interface ResponseMeta {
  requestId: string;
  timestamp: string;
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
  meta: ResponseMeta & { pagination?: PaginationMeta };
}

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiFailure {
  success: false;
  error: ApiErrorBody;
  meta: ResponseMeta;
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export type DependencyName = 'database' | 'cache' | 'storage';
export type DependencyStatus = 'up' | 'down';

export interface LivenessReport {
  status: 'ok';
  version: string;
  uptimeSeconds: number;
}

export interface ReadinessReport {
  status: 'ready' | 'unavailable';
  dependencies: Record<DependencyName, DependencyStatus>;
}
export * from './residents.js';
export * from './registration.js';
export * from './accommodation.js';
export * from './care.js';
export * from './clinical.js';
export * from './medication.js';
export * from './workforce.js';
export * from './scheduling.js';
export * from './support.js';
export * from './meals.js';
export * from './morning.js';
export * from './rounds.js';
export * from './timeline.js';
export * from './summary.js';
export * from './charts.js';
export * from './instructions.js';
export * from './access-control.js';
export * from './engagement.js';
export * from './inventory.js';
export * from './maintenance.js';
export * from './finance.js';
export * from './family.js';
export * from './messaging.js';
export * from './reporting.js';
export * from './integrations.js';
export * from './daily-reports.js';
export * from './support-plan.js';

/** A role offered by the local development login. */
export interface DevelopmentRole {
  role: string;
  label: string;
}
export * from './configuration.js';
export * from './features.js';
