/**
 * Builds the HTTP API. Routes are added by the modules that own them.
 */
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import { authRoutes } from './auth';
import type { Db } from './db';
import { realClock, type Clock } from './game/clock';
import { attachGame } from './ws';
import { progressRoutes } from './progressRoutes';

export interface AppOptions {
  db: Db; allowedOrigin: string; logger?: boolean;
  /** How many proxies sit in front of the server (Render's load balancer). Only that many
   *  right-most X-Forwarded-For entries are trusted, so clients can't fake their address.
   *  0 = no proxy: use the socket address. */
  proxyHops?: number;
  /** Time source for matches (tests pass a manual clock). */
  clock?: Clock;
}

export async function buildApp(opts: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger: opts.logger ?? false, trustProxy: (_addr: string, hop: number) => hop < (opts.proxyHops ?? 0), bodyLimit: 16 * 1024 });
  await app.register(cors, { origin: (origin, cb) => cb(null, origin === opts.allowedOrigin), credentials: false,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], allowedHeaders: ['authorization', 'content-type'], maxAge: 600 });

  app.get('/health', async () => {
    await opts.db.query('select 1');   // the browser's wake-up check also wakes the database
    return { ok: true };
  });
  // How many proxies stand in front of us: the X-Forwarded-For entries a normal request arrives with.
  app.get('/health/proxies', async req => {
    const h = req.headers['x-forwarded-for'];
    const list = (Array.isArray(h) ? h.join(',') : h ?? '').split(',').map(x => x.trim()).filter(Boolean);
    return { forwarded: list.length };
  });
  // Errors: client mistakes become a plain 400, server faults never leak details.
  app.setErrorHandler((err: { statusCode?: number }, req, reply) => {
    const code = err.statusCode ?? 500;
    if (code === 429) return reply.code(429).send({ error: 'rate_limited' });
    if (code >= 400 && code < 500) return reply.code(400).send({ error: 'bad_request' });
    req.log.error(err);
    return reply.code(500).send({ error: 'server_error' });
  });
  await app.register(rateLimit, { global: false });
  const { requireUser } = authRoutes(app, opts.db);
  progressRoutes(app, opts.db, requireUser);
  const game = attachGame(app, { db: opts.db, allowedOrigin: opts.allowedOrigin, clock: opts.clock ?? realClock });
  app.decorate('game', game);
  // preClose: sockets must be closed before the HTTP server can finish closing.
  app.addHook('preClose', async () => game.close());
  return app;
}
