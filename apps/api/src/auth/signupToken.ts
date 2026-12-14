import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * A short-lived, signed note that says "this person proved they own this Google account / email";
 * the app hands it back with the username they pick. Nothing is stored until then.
 *
 * AUTH_SECRET signs it; without one a random per-process secret is used (a restart in the middle
 * of picking a username just means tapping Google again).
 */

export type SignupClaim =
  | { kind: 'google'; sub: string; email: string | null; name: string | null }
  | { kind: 'email'; email: string };

const TTL_MS = 30 * 60_000;
const secret = process.env.AUTH_SECRET || randomBytes(32).toString('hex');

const sign = (body: string) => createHmac('sha256', secret).update(body).digest('base64url');

export function makeSignupToken(claim: SignupClaim): string {
  const body = Buffer.from(JSON.stringify({ ...claim, exp: Date.now() + TTL_MS })).toString('base64url');
  return `${body}.${sign(body)}`;
}

export function readSignupToken(token: string): SignupClaim | null {
  const [body, mac] = token.split('.');
  if (!body || !mac) return null;
  const want = Buffer.from(sign(body));
  const got = Buffer.from(mac);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const { exp, ...claim } = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (typeof exp !== 'number' || exp < Date.now()) return null;
    return claim as SignupClaim;
  } catch {
    return null;
  }
}
