import { VersioningType } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { API_PREFIX, API_VERSION, APP } from '@carenest/constants';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import type { Env } from './config/env.js';
import { RequestCounters } from './modules/monitoring/counters.js';

/** HTTP configuration shared by the server entry point and integration tests. */
export function configureApp(app: NestExpressApplication, env: Env): void {
  app.useLogger(app.get(Logger));
  app.set('trust proxy', env.TRUST_PROXY_HOPS);
  const counters = app.get(RequestCounters);
  app.use(
    (
      _request: unknown,
      response: { statusCode: number; on(event: 'finish', done: () => void): void },
      next: () => void,
    ) => {
      const started = performance.now();
      response.on('finish', () =>
        counters.record(response.statusCode, performance.now() - started),
      );
      next();
    },
  );
  app.disable('x-powered-by');
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          // Local development is served over plain HTTP.
          upgradeInsecureRequests: env.NODE_ENV === 'production' ? [] : null,
        },
      },
    }),
  );
  // API responses may contain personal data and must never be stored by caches.
  app.use(
    (_request: unknown, response: { setHeader(k: string, v: string): void }, next: () => void) => {
      response.setHeader('Cache-Control', 'no-store');
      next();
    },
  );
  app.use(cookieParser());
  app.useBodyParser('json', { limit: '1mb' });
  app.enableCors({
    origin: env.WEB_ORIGINS,
    credentials: true,
    exposedHeaders: ['x-request-id', 'x-session-expires'],
  });
  app.setGlobalPrefix(API_PREFIX);
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: API_VERSION });
  app.enableShutdownHooks();

  if (env.API_DOCS_ENABLED) {
    const config = new DocumentBuilder()
      .setTitle(`${APP.name} API`)
      .setDescription(APP.fullName)
      .setVersion(APP.version)
      .build();
    SwaggerModule.setup(`${API_PREFIX}/docs`, app, () => SwaggerModule.createDocument(app, config));
  }
}
