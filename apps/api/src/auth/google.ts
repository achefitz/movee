import { createPublicKey, verify, type KeyObject } from 'node:crypto';

/**
 * Verifies a Google Sign-In ID token (a JWT signed by Google) without any SDK:
 * RS256 signature against Google's published keys, issuer, audience (our OAuth client ids) and expiry.
 *
 * GOOGLE_CLIENT_ID: the OAuth client id(s) the app signs in with, comma-separated
 * (web, and later iOS / Android).
 */

const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);
const SKEW_S = 60;

export type GoogleIdentity = {
  sub: string;
  /** Lowercased; null unless Google says it's verified. */
  email: string | null;
  name: string | null;
};

export const googleClientIds = () =>
  (process.env.GOOGLE_CLIENT_ID ?? '').split(',').map(s => s.trim()).filter(Boolean);

export const googleConfigured = () => googleClientIds().length > 0;

let keys: { byKid: Map<string, KeyObject>; until: number } | null = null;

async function googleKeys(force = false): Promise<Map<string, KeyObject>> {
  if (keys && !force && keys.until > Date.now()) return keys.byKid;
  const res = await fetch(JWKS_URL, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`Google keys: HTTP ${res.status}`);
  const body = await res.json() as { keys: Array<{ kid: string } & Record<string, unknown>> };
  const byKid = new Map<string, KeyObject>();
  for (const k of body.keys ?? []) {
    try { byKid.set(k.kid, createPublicKey({ key: k as any, format: 'jwk' })); } catch {}
  }
  const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get('cache-control') ?? '')?.[1]) || 3600;
  keys = { byKid, until: Date.now() + Math.min(maxAge, 6 * 3600) * 1000 };
  return byKid;
}

const b64json = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));

/** The signed-in Google account, or null when the token isn't a valid one for our app. */
export async function verifyGoogleIdToken(idToken: string): Promise<GoogleIdentity | null> {
  const audiences = googleClientIds();
  if (!audiences.length) return null;
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  let header: { alg?: string; kid?: string };
  let claims: Record<string, unknown>;
  try {
    header = b64json(parts[0]);
    claims = b64json(parts[1]);
  } catch {
    return null;
  }
  if (header.alg !== 'RS256' || !header.kid) return null;

  let key = (await googleKeys()).get(header.kid);
  if (!key) key = (await googleKeys(true)).get(header.kid); // Google rotated its keys
  if (!key) return null;
  const signed = Buffer.from(`${parts[0]}.${parts[1]}`);
  if (!verify('RSA-SHA256', signed, key, Buffer.from(parts[2], 'base64url'))) return null;

  const now = Date.now() / 1000;
  const aud = claims.aud;
  if (!ISSUERS.has(String(claims.iss))) return null;
  if (typeof aud !== 'string' || !audiences.includes(aud)) return null;
  if (typeof claims.exp !== 'number' || claims.exp + SKEW_S < now) return null;
  if (typeof claims.iat === 'number' && claims.iat - SKEW_S > now) return null;
  if (typeof claims.sub !== 'string' || !claims.sub) return null;

  const verified = claims.email_verified === true || claims.email_verified === 'true';
  return {
    sub: claims.sub,
    email: verified && typeof claims.email === 'string' ? claims.email.toLowerCase() : null,
    name: typeof claims.name === 'string' ? claims.name : null,
  };
}
