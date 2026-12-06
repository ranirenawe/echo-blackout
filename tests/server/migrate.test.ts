import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openDb, type Db } from '../../server/db';
import { migrate } from '../../server/migrate';

let db: Db;
beforeAll(async () => { db = await openDb('memory://'); await migrate(db); });
afterAll(async () => { await db.close(); });

describe('migrations', () => {
  it('runs each migration once', async () => {
    await migrate(db);
    const { rows } = await db.query<{ n: number }>('select count(*)::int as n from migrations');
    expect(rows[0].n).toBe(1);
  });

  it('refuses negative coins', async () => {
    const { rows } = await db.query<{ id: string }>("insert into users (display_name) values ('Tester1') returning id");
    await expect(db.query('insert into profiles (user_id, coins) values ($1, -1)', [rows[0].id])).rejects.toThrow();
  });

  it('rolls back a failed transaction', async () => {
    await expect(db.tx(async q => {
      await q.query("insert into users (display_name) values ('Rollback1')");
      throw new Error('boom');
    })).rejects.toThrow('boom');
    const { rows } = await db.query("select 1 from users where display_name = 'Rollback1'");
    expect(rows).toHaveLength(0);
  });
});
