/**
 * Builds the HTTP API. Routes are added by the modules that own them.
 */
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import { authRoutes } from './auth';
import type { Db } from './db';

export interface AppOptions { db: Db; allowedOrigin: string; logger?: boolean }

export async function buildApp(opts: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger: opts.logger ?? false, trustProxy: true, bodyLimit: 16 * 1024 });
  await app.register(cors, { origin: (origin, cb) => cb(null, origin === opts.allowedOrigin), credentials: false });

  app.get('/health', async () => {
    await opts.db.query('select 1');   // the keep-alive ping also wakes the database
    return { ok: true };
  });
  await app.register(rateLimit, { global: false });
  authRoutes(app, opts.db);
  return app;
}
