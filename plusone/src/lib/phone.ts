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
