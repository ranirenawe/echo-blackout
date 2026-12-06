/**
 * Runs the SQL files in server/migrations in name order, each one once.
 */
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { Db } from './db';

const DIR = fileURLToPath(new URL('./migrations/', import.meta.url));

export async function migrate(db: Db): Promise<void> {
  await db.exec('create table if not exists migrations (name text primary key, ran_at timestamptz not null default now())');
  const files = (await readdir(DIR)).filter(f => f.endsWith('.sql')).sort();
  for (const name of files){
    const sql = await readFile(DIR + name, 'utf8');
    await db.tx(async q => {
      const done = await q.query('select 1 from migrations where name = $1', [name]);
      if (done.rows.length) return;
      await q.exec(sql);
      await q.query('insert into migrations (name) values ($1)', [name]);
    });
  }
}
