import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../server/app';
import { openDb, type Db } from '../../server/db';
import { migrate } from '../../server/migrate';

export const ORIGIN = 'http://localhost:5173';

/** A migrated in-memory database and an app on top of it. */
export async function testApp(): Promise<{ app: FastifyInstance; db: Db }> {
  const db = await openDb('memory://');
  await migrate(db);
  const app = await buildApp({ db, allowedOrigin: ORIGIN });
  return { app, db };
}
