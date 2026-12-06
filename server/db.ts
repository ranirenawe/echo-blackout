/**
 * The database behind a tiny interface, so the same code runs on real Postgres
 * (Neon in production, through `pg`) and on PGlite (Postgres compiled to WASM,
 * in-process) for tests and local development.
 */
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';

export interface Db {
  query<T = Record<string, any>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  /** Runs several statements (no parameters). Used for migration files. */
  exec(sql: string): Promise<void>;
  /** Runs `fn` in one transaction: committed if it resolves, rolled back if it throws. */
  tx<R>(fn: (q: Db) => Promise<R>): Promise<R>;
  close(): Promise<void>;
}

/** `url` set → Postgres pool. Unset → PGlite stored in `.pgdata`. `memory://` → in-memory PGlite. */
export async function openDb(url: string | undefined): Promise<Db> {
  if (url && /^postgres(ql)?:\/\//.test(url)) return pgDb(url);
  const lite = new PGlite(url === 'memory://' ? undefined : (url || './.pgdata'));
  await lite.waitReady;
  return liteDb(lite);
}

function pgDb(url: string): Db {
  const pool = new pg.Pool({ connectionString: url, max: 5, ssl: /sslmode=require|neon\.tech/.test(url) ? { rejectUnauthorized: true } : undefined });
  // An idle pooled connection can be closed by the database (Neon suspends when idle, restarts...).
  // pg then emits 'error' on the pool; unhandled, that would crash the whole server.
  pool.on('error', e => console.warn('postgres idle client error:', e.message));
  const on = (c: pg.Pool | pg.PoolClient, inTx: boolean): Db => ({
    query: async (sql, params) => ({ rows: (await c.query(sql, params as any[])).rows }),
    exec: async sql => { await c.query(sql); },
    tx: async fn => {
      if (inTx) return fn(on(c, true));
      const client = await pool.connect();
      try {
        await client.query('begin');
        const r = await fn(on(client, true));
        await client.query('commit');
        return r;
      } catch (e) { await client.query('rollback').catch(() => {}); throw e; }
      finally { client.release(); }
    },
    close: async () => { if (!inTx) await pool.end(); },
  });
  return on(pool, false);
}

type LiteQ = Pick<PGlite, 'query' | 'exec'>;
function liteDb(lite: PGlite): Db {
  const on = (c: LiteQ, inTx: boolean): Db => ({
    query: async (sql, params) => ({ rows: (await c.query(sql, params as any[])).rows as any[] }),
    exec: async sql => { await c.exec(sql); },
    tx: async fn => inTx ? fn(on(c, true)) : lite.transaction(t => fn(on(t, true))),
    close: async () => { if (!inTx) await lite.close(); },
  });
  return on(lite, false);
}
