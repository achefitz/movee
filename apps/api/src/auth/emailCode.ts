import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { logger } from '../lib/logger';

/**
 * "Use email instead": a 6-digit code sent with Brevo's transactional email API.
 *
 * BREVO_API_KEY and BREVO_SENDER_EMAIL (a sender verified in Brevo) turn it on; optional
 * BREVO_SENDER_NAME (default "Movee"). Without them the app hides the option.
 *
 * Codes live in memory (one instance on Render; a code lasts 10 minutes), hashed, 5 tries each.
 */

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';
const CODE_TTL_MS = 10 * 60_000;
const MAX_TRIES = 5;

export const emailConfigured = () => !!(process.env.BREVO_API_KEY && process.env.BREVO_SENDER_EMAIL);

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const codes = new Map<string, { hash: Buffer; expires: number; tries: number }>();
const hashOf = (email: string, code: string) => createHash('sha256').update(`${email}\n${code}`).digest();

function prune() {
  const now = Date.now();
  for (const [k, v] of codes) if (v.expires < now) codes.delete(k);
}

/** Makes a code for `email` (replacing any earlier one) and emails it. Throws if Brevo fails. */
export async function sendEmailCode(email: string): Promise<void> {
  prune();
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  codes.set(email, { hash: hashOf(email, code), expires: Date.now() + CODE_TTL_MS, tries: 0 });

  const res = await fetch(BREVO_URL, {
    method: 'POST',
    headers: { 'api-key': process.env.BREVO_API_KEY!, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { email: process.env.BREVO_SENDER_EMAIL, name: process.env.BREVO_SENDER_NAME || 'Movee' },
      to: [{ email }],
      subject: `${code} is your Movee code`,
      textContent: `Your Movee sign-in code is ${code}\n\nIt expires in 10 minutes. If you didn't ask for it, ignore this email.`,
      htmlContent: `<p>Your Movee sign-in code is</p><p style="font-size:28px;font-weight:700;letter-spacing:4px">${code}</p><p>It expires in 10 minutes. If you didn't ask for it, ignore this email.</p>`,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    codes.delete(email);
    logger.error({ status: res.status, body: (await res.text().catch(() => '')).slice(0, 300) }, 'brevo send failed');
    throw new Error('email send failed');
  }
}

/** True once for the right code; wrong guesses use up tries. */
export function checkEmailCode(email: string, code: string): boolean {
  const entry = codes.get(email);
  if (!entry || entry.expires < Date.now()) return false;
  const ok = timingSafeEqual(entry.hash, hashOf(email, code));
  if (ok || ++entry.tries >= MAX_TRIES) codes.delete(email);
  return ok;
}
