import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  StreamableFile,
} from '@nestjs/common';
import type { ApiSuccess } from '@carenest/types';
import { map, type Observable } from 'rxjs';
import { Page } from '../pagination.js';
import { responseMeta } from '../response-meta.js';

/** Wraps handler results in the standard success envelope. File streams pass through. */
@Injectable()
export class ResponseEnvelopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      map((data: unknown) => {
        if (data instanceof StreamableFile) return data;
        const page = data instanceof Page ? data : null;
        const envelope: ApiSuccess<unknown> = {
          success: true,
          data: page ? page.items : (data ?? null),
          meta: {
            ...responseMeta(context),
            ...(page ? { pagination: page.pagination } : {}),
          },
        };
        return envelope;
      }),
    );
  }
}
