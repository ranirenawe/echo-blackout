/**
 * Server entry point: reads the environment, migrates the database and listens.
 */
import { buildApp } from './app';
import { openDb } from './db';
import { migrate } from './migrate';

const PORT = Number(process.env.PORT) || 8787;
const PROXY_HOPS = Number(process.env.TRUST_PROXY_HOPS) || 0;
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || 'http://localhost:5173';

const db = await openDb(process.env.DATABASE_URL);
await migrate(db);
const app = await buildApp({ db, allowedOrigin: ALLOWED_ORIGIN, proxyHops: PROXY_HOPS, logger: true });
await app.listen({ host: '0.0.0.0', port: PORT });

const stop = async () => { await app.close(); await db.close(); process.exit(0); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
