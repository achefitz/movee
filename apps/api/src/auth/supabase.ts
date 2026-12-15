/**
 * Sign-in with Supabase Auth (the same setup as PlusOne): Supabase runs "Continue with Google"
 * and the emailed 6-digit code; Movee keeps its own accounts and sessions.
 *
 * The app signs in with Supabase, then hands us the Supabase access token. We ask Supabase who it
 * belongs to (GET /auth/v1/user, which checks the token), so any project signing setup works.
 *
 * SUPABASE_URL (https://<project>.supabase.co) + SUPABASE_ANON_KEY (the public "anon" key) turn it on.
 * Both are public values; the app gets them from GET /api/auth/options.
 */

export type SupabaseIdentity = {
  /** Supabase user id. */
  id: string;
  /** Lowercased; null unless Supabase has confirmed it (Google or a used email code both do). */
  email: string | null;
  name: string | null;
};

// Just the project URL: tolerate a pasted API path like ".../rest/v1" or ".../auth/v1".
const url = () => (process.env.SUPABASE_URL ?? '').trim().replace(/\/+$/, '').replace(/\/(rest|auth)\/v1$/, '');
const anonKey = () => (process.env.SUPABASE_ANON_KEY ?? '').trim();

export const supabaseConfigured = () => !!(url() && anonKey());

export const supabasePublicConfig = () =>
  supabaseConfigured() ? { url: url(), anonKey: anonKey() } : null;

/** Who this Supabase access token belongs to, or null if Supabase doesn't accept it. */
export async function verifySupabaseToken(accessToken: string): Promise<SupabaseIdentity | null> {
  if (!supabaseConfigured()) return null;
  const res = await fetch(`${url()}/auth/v1/user`, {
    headers: { apikey: anonKey(), authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(8000),
  });
  if (res.status === 401 || res.status === 403 || res.status === 400) return null;
  if (!res.ok) throw new Error(`Supabase user check: HTTP ${res.status}`);
  const u = await res.json() as {
    id?: string; email?: string | null; email_confirmed_at?: string | null;
    user_metadata?: Record<string, unknown>;
  };
  if (!u.id) return null;
  const meta = u.user_metadata ?? {};
  const name = [meta.full_name, meta.name, meta.given_name].find(v => typeof v === 'string' && v.trim());
  return {
    id: u.id,
    email: u.email && u.email_confirmed_at ? u.email.toLowerCase() : null,
    name: (name as string | undefined)?.trim() ?? null,
  };
}
