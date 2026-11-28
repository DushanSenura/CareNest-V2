import type { ArgumentsHost } from '@nestjs/common';
import type { ResponseMeta } from '@carenest/types';

export function responseMeta(host: ArgumentsHost): ResponseMeta {
  const request = host.switchToHttp().getRequest<{ id?: unknown }>();
  return {
    requestId: typeof request.id === 'string' ? request.id : '',
    timestamp: new Date().toISOString(),
  };
}
