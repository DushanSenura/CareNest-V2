import { BadRequestException, NotFoundException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { describeException } from './all-exceptions.filter.js';

describe('describeException', () => {
  it('maps HTTP exceptions to a named code', () => {
    expect(describeException(new NotFoundException('Missing'))).toEqual({
      status: 404,
      error: { code: 'NOT_FOUND', message: 'Missing' },
    });
  });

  it('keeps explicit codes and details', () => {
    const exception = new BadRequestException({
      code: 'VALIDATION_FAILED',
      message: 'Invalid',
      details: ['name is required'],
    });
    expect(describeException(exception).error).toEqual({
      code: 'VALIDATION_FAILED',
      message: 'Invalid',
      details: ['name is required'],
    });
  });

  it('hides internal failure information', () => {
    const result = describeException(new Error('password=hunter2 rejected for resident 12'));
    expect(result.status).toBe(500);
    expect(JSON.stringify(result)).not.toContain('hunter2');
  });
});
