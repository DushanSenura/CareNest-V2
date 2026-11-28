import 'reflect-metadata';
import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { loadEnv } from '../config/env.js';

/** Runs a maintenance task with the application's own services, without an HTTP server. */
export async function withApplication(
  task: (app: INestApplicationContext, env: ReturnType<typeof loadEnv>) => Promise<void>,
): Promise<void> {
  const env = loadEnv();
  const app = await NestFactory.createApplicationContext(
    AppModule.register({ ...env, LOG_LEVEL: 'silent' }),
    { logger: ['error'] },
  );
  try {
    await task(app, env);
  } finally {
    await app.close();
  }
}
