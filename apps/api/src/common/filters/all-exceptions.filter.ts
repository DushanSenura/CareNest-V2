import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { ApiErrorBody, ApiFailure } from '@carenest/types';
import { responseMeta } from '../response-meta.js';

interface JsonResponse {
  status(code: number): { json(body: unknown): void };
}

export function describeException(exception: unknown): { status: number; error: ApiErrorBody } {
  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    const body = exception.getResponse();
    const fields = typeof body === 'object' ? (body as Partial<ApiErrorBody>) : {};
    return {
      status,
      error: {
        code: typeof fields.code === 'string' ? fields.code : statusCodeName(status),
        message: typeof fields.message === 'string' ? fields.message : exception.message,
        ...(fields.details === undefined ? {} : { details: fields.details }),
      },
    };
  }

  // A unique constraint, including one lost to a concurrent request.
  if ((exception as { code?: unknown } | null)?.code === 'P2002') {
    return {
      status: HttpStatus.CONFLICT,
      error: { code: 'ALREADY_EXISTS', message: 'A record with these details already exists.' },
    };
  }

  // Unknown failures are never described to the client.
  return {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    error: { code: 'INTERNAL_SERVER_ERROR', message: 'An unexpected error occurred.' },
  };
}

function statusCodeName(status: number): string {
  return HttpStatus[status] ?? 'ERROR';
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const { status, error } = describeException(exception);
    const meta = responseMeta(host);
    if (status === HttpStatus.INTERNAL_SERVER_ERROR) {
      // Log the type and stack only: messages from drivers can embed record data.
      this.logger.error({
        msg: 'Unhandled exception',
        requestId: meta.requestId,
        type: exception instanceof Error ? exception.name : typeof exception,
        stack: exception instanceof Error ? stackFrames(exception) : undefined,
      });
    }
    const body: ApiFailure = { success: false, error, meta };
    host.switchToHttp().getResponse<JsonResponse>().status(status).json(body);
  }
}

function stackFrames(error: Error): string | undefined {
  return error.stack
    ?.split('\n')
    .filter((line) => line.trimStart().startsWith('at '))
    .join('\n');
}
