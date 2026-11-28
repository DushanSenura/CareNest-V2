import { describe, expect, it } from 'vitest';
import { paginationQuerySchema } from './pagination.js';

describe('paginationQuerySchema', () => {
  it('applies defaults', () => {
    expect(paginationQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20, sortOrder: 'asc' });
  });

  it('coerces query-string numbers', () => {
    expect(paginationQuerySchema.parse({ page: '3', pageSize: '50' })).toMatchObject({
      page: 3,
      pageSize: 50,
    });
  });

  it.each([{ page: 0 }, { pageSize: 101 }, { page: 1.5 }, { sortOrder: 'sideways' }])(
    'rejects %o',
    (query) => {
      expect(paginationQuerySchema.safeParse(query).success).toBe(false);
    },
  );
});
