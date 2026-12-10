// Brings the database up to date: db/platform.sql, then each db/migrations file not applied
// yet (recorded in schema_migrations), then the AMC theaters (seed.sql) and the films now
// playing (movies.sql), both safe to run again. Render runs this on every deploy.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pool } from './db.ts';

const DB = join(import.meta.dirname, '..', 'db');
const read = (f: string) => readFileSync(join(DB, f), 'utf8');

const client = await pool.connect();
try {
  await client.query(read('platform.sql'));
  const done = new Set((await client.query('select name from public.schema_migrations')).rows.map((r) => r.name));
  for (const f of readdirSync(join(DB, 'migrations')).filter((n) => n.endsWith('.sql')).sort()) {
    if (done.has(f)) continue;
    await client.query('begin');
    try {
      await client.query(read(join('migrations', f)));
      await client.query('insert into public.schema_migrations (name) values ($1)', [f]);
      await client.query('commit');
      console.log(`applied ${f}`);
    } catch (e) {
      await client.query('rollback');
      throw new Error(`${f}: ${(e as Error).message}`);
    }
  }
  await client.query(read('seed.sql'));
  await client.query(read('movies.sql'));
  const { rows } = await client.query('select count(*)::int as n from public.movies where in_theaters');
  console.log(`database ready: ${rows[0].n} films in theaters`);
} finally {
  client.release();
  await pool.end();
}
