import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { freshDb } from './helpers';

// Only meaningful on real Postgres: a dropped pooled connection must not crash the process.
describe.skipIf(!process.env.TEST_DATABASE_URL)('Postgres pool', () => {
  it('survives the database killing an idle connection', async () => {
    const db = await freshDb();
    const { rows } = await db.query<{ pid: number }>('select pg_backend_pid() as pid');
    const crashes: unknown[] = [], onCrash = (e: unknown) => crashes.push(e);
    process.on('uncaughtException', onCrash);
    try {
      const admin = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
      await admin.connect(); await admin.query('select pg_terminate_backend($1)', [rows[0].pid]); await admin.end();
      await new Promise(r => setTimeout(r, 300));
      expect(crashes).toEqual([]);
      expect((await db.query<{ n: number }>('select 1 as n')).rows[0].n).toBe(1);
    } finally { process.off('uncaughtException', onCrash); await db.close(); }
  });
});
