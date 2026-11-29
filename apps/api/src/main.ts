import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { loadEnv } from './config/env.js';

const env = loadEnv();
const app = await NestFactory.create<NestExpressApplication>(AppModule.register(env), {
  bufferLogs: true,
  // Payment notifications are verified against the exact bytes received.
  rawBody: true,
});
configureApp(app, env);
// Outlive the idle connections that the web server and reverse proxies keep open; otherwise a
// request sent as Node closes one fails with "socket hang up".
const server = app.getHttpServer();
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;
await app.listen(env.API_PORT, env.API_HOST);
