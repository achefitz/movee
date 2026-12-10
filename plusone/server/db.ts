import pg from 'pg';

// Timestamps go to the app as ISO strings ("2026-12-12T00:30:00.000Z"), like Supabase sent them.
const parseTimestamptz = pg.types.getTypeParser(1184);
pg.types.setTypeParser(1184, (v: string) => (parseTimestamptz(v) as Date).toISOString());

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set (the Neon connection string).');

export const pool = new pg.Pool({
  connectionString: url,
  // Neon needs TLS; a local Postgres usually has none.
  ssl: /localhost|127\.0\.0\.1|host=\//.test(url) || process.env.PGSSLMODE === 'disable' ? undefined : { rejectUnauthorized: true },
  max: 5,
  idleTimeoutMillis: 30_000,
});

export type Query = <R = any>(sql: string, params?: unknown[]) => Promise<R[]>;

/**
 * Runs `fn` in one transaction as the signed-in user, the way Supabase ran requests:
 * role `authenticated` (or `anon` when signed out) and `auth.uid()` = their id. So every RLS
 * policy and function check in db/migrations applies exactly as tested.
 */
export async function asUser<T>(uid: string | null, fn: (q: Query) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(uid ? 'set local role authenticated' : 'set local role anon');
    await client.query("select set_config('request.jwt.claim.sub', $1, true)", [uid ?? '']);
    const result = await fn(async (sql, params) => (await client.query(sql, params as any[])).rows);
    await client.query('commit');
    return result;
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/** As the database owner: only for auth tables, which no user role can touch. */
export const owner: Query = async (sql, params) => (await pool.query(sql, params as any[])).rows;
