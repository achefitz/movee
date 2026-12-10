import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { asUser, owner } from './db.ts';

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
const SESSION_DAYS = 60;
export const MIN_PASSWORD = 8;

/** An error whose message the app shows through friendlyError(). */
export class UserError extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}

async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  const key = await scryptAsync(pw, salt, 64);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}
async function checkPassword(pw: string, stored: string | null) {
  const [kind, salt, key] = (stored ?? '').split('$');
  if (kind !== 'scrypt' || !salt || !key) {
    await scryptAsync(pw, randomBytes(16), 64); // same time as a real check
    return false;
  }
  const want = Buffer.from(key, 'base64');
  const got = await scryptAsync(pw, Buffer.from(salt, 'base64'), want.length);
  return timingSafeEqual(want, got);
}

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

async function newSession(userId: string) {
  const token = randomBytes(32).toString('base64url');
  await owner(`insert into auth.sessions (token_hash, user_id, expires_at) values ($1, $2, now() + make_interval(days => $3))`,
    [sha256(token), userId, SESSION_DAYS]);
  return token;
}

/** The user id for a bearer token, or null. Sessions slide: each use pushes expiry out again. */
export async function userForToken(token: string | null): Promise<string | null> {
  if (!token) return null;
  const rows = await owner<{ user_id: string }>(
    `update auth.sessions set expires_at = now() + make_interval(days => $2)
      where token_hash = $1 and expires_at > now() returning user_id`, [sha256(token), SESSION_DAYS]);
  return rows[0]?.user_id ?? null;
}

const cleanEmail = (e: unknown) => String(e ?? '').trim().toLowerCase();
const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 254;

export async function signUp(body: any): Promise<string> {
  const email = cleanEmail(body.email);
  const password = String(body.password ?? '');
  if (!validEmail(email)) throw new UserError('Unable to validate email address');
  if (password.length < MIN_PASSWORD || password.length > 200) throw new UserError('weak_password');
  if (!String(body.first ?? '').trim()) throw new UserError('invalid_name');

  const hash = await hashPassword(password);
  const rows = await owner<{ id: string }>(
    `insert into auth.users (email, password_hash) values ($1, $2) on conflict ((lower(email))) do nothing returning id`,
    [email, hash]);
  if (!rows[0]) throw new UserError('User already registered');
  const id = rows[0].id;
  try {
    await asUser(id, (q) => q('select public.set_my_name($1, $2)', [body.first, body.last ?? '']));
  } catch (e) {
    await owner('delete from auth.users where id = $1', [id]);
    throw e;
  }
  return newSession(id);
}

export async function signIn(body: any): Promise<string> {
  const email = cleanEmail(body.email);
  const rows = await owner<{ id: string; password_hash: string }>(
    'select id, password_hash from auth.users where lower(email) = $1', [email]);
  const ok = await checkPassword(String(body.password ?? ''), rows[0]?.password_hash ?? null);
  if (!rows[0] || !ok) throw new UserError('Invalid login credentials');
  return newSession(rows[0].id);
}

export async function signOut(token: string | null) {
  if (token) await owner('delete from auth.sessions where token_hash = $1', [sha256(token)]);
}

export async function emailFor(uid: string): Promise<string | null> {
  return (await owner<{ email: string }>('select email from auth.users where id = $1', [uid]))[0]?.email ?? null;
}

/** Small in-memory limiter (one Render instance): `limit` hits per `windowMs` per key. */
const hits = new Map<string, number[]>();
export function rateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => t > now - windowMs);
  if (list.length >= limit) throw new UserError('rate limit', 429);
  list.push(now);
  hits.set(key, list);
  if (hits.size > 10_000) for (const [k, v] of hits) if (!v.some((t) => t > now - windowMs)) hits.delete(k);
}
