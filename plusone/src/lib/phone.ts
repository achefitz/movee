import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';

/**
 * A phone number in E.164 form ("+12125550123"), or null if it can't be one.
 * Numbers without a country code are taken as US numbers (PlusOne is NYC-only for now).
 */
export function normalizePhone(raw: string): string | null {
  const plus = raw.trim().startsWith('+');
  const digits = raw.replace(/\D/g, '');
  if (plus) return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  return null;
}

/** SHA-256 hex of the E.164 number: the same value the database keeps (public.phone_hash). */
export const hashPhone = (e164: string) => digestStringAsync(CryptoDigestAlgorithm.SHA256, e164);

/** "(212) •••-0147" for a US number, "+44 ••• 0147" otherwise: enough to recognise, not to read out. */
export function maskPhone(e164: string): string {
  const d = e164.replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('1')) return `(${d.slice(1, 4)}) •••-${d.slice(-4)}`;
  return `+${d.slice(0, d.length - 7)} ••• ${d.slice(-4)}`;
}

/** As you type a US number: "(212) 555-0147". Anything starting with + is left alone. */
export function formatPhoneInput(raw: string): string {
  if (raw.trim().startsWith('+')) return raw;
  const d = raw.replace(/\D/g, '').replace(/^1(?=\d{10})/, '').slice(0, 10);
  if (d.length < 4) return d;
  if (d.length < 7) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}
