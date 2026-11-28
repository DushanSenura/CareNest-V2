import type { ApiSuccess, PaginationMeta } from '@carenest/types';
import type { PaginationQuery } from '@carenest/validation';

/** Returned by list services; the response interceptor moves the metadata into `meta`. */
export class Page<T> {
  readonly pagination: NonNullable<ApiSuccess<unknown>['meta']['pagination']>;

  constructor(
    readonly items: T[],
    totalItems: number,
    query: Pick<PaginationQuery, 'page' | 'pageSize'>,
  ) {
    const pagination: PaginationMeta = {
      page: query.page,
      pageSize: query.pageSize,
      totalItems,
      totalPages: Math.ceil(totalItems / query.pageSize),
    };
    this.pagination = pagination;
  }
}

export const pageArgs = (query: Pick<PaginationQuery, 'page' | 'pageSize'>) => ({
  skip: (query.page - 1) * query.pageSize,
  take: query.pageSize,
});

export const contains = (value: string) => ({ contains: value, mode: 'insensitive' as const });

export function versionConflict() {
  return {
    code: 'VERSION_CONFLICT',
    message: 'Someone else changed this record. Reload it and apply your change again.',
  };
}
