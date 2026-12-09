import { randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { buildApp } from '../../server/app';
import type { Clock } from '../../server/game/clock';
import { openDb, type Db } from '../../server/db';
import { migrate } from '../../server/migrate';

export const ORIGIN = 'http://localhost:5173';

/**
 * An empty, migrated database. With TEST_DATABASE_URL set (CI, or a local
 * Postgres) each call gets its own fresh database on that server, so tests
 * about concurrent transactions run against real Postgres. Otherwise it is an
 * in-memory PGlite.
 */
export async function freshDb(): Promise<Db> {
  const base = process.env.TEST_DATABASE_URL;
  let url = 'memory://';
  if (base){
    const name = 't_' + randomBytes(6).toString('hex');
    const admin = new pg.Client({ connectionString: base });
    await admin.connect(); await admin.query(`create database ${name}`); await admin.end();
    const u = new URL(base); u.pathname = '/' + name; url = u.toString();
  }
  const db = await openDb(url);
  await migrate(db);
  return db;
}

/** A fresh database and an app on top of it. */
export async function testApp(opts: { clock?: Clock } = {}): Promise<{ app: FastifyInstance; db: Db }> {
  const db = await freshDb();
  const app = await buildApp({ db, allowedOrigin: ORIGIN, clock: opts.clock });
  return { app, db };
}
