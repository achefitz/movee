import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { apiFetch } from './api';

/**
 * Google and emailed-code sign-in through Supabase Auth, the same way PlusOne does it.
 * Supabase only proves who someone is: right after, its access token is traded for a normal
 * Movee session (POST /api/auth/supabase) and the Supabase session is dropped.
 *
 * The project URL and public anon key come from the API (GET /api/auth/options), so turning
 * this on only needs SUPABASE_URL + SUPABASE_ANON_KEY on the API.
 */

export type AuthOptions = { google: boolean; email: boolean; supabase: { url: string; anonKey: string } | null };

let options: Promise<AuthOptions> | null = null;
let client: SupabaseClient | null = null;

export function getAuthOptions(): Promise<AuthOptions> {
  options ??= apiFetch<AuthOptions>('/api/auth/options', { auth: false }).catch(e => {
    options = null; // try again next time
    throw e;
  });
  return options;
}

async function supabase(): Promise<SupabaseClient> {
  if (client) return client;
  const { supabase: cfg } = await getAuthOptions();
  if (!cfg) throw new Error("Google and email sign-in aren't set up yet.");
  client ??= createClient(cfg.url, cfg.anonKey, {
    auth: {
      flowType: 'pkce',
      // Web: Google and the email's link come back to /login?code=…, which the client picks up.
      detectSessionInUrl: Platform.OS === 'web',
      persistSession: true, // keeps the PKCE verifier across the trip to Google
      autoRefreshToken: false,
      storage: Platform.OS === 'web' ? undefined : AsyncStorage,
      storageKey: 'movee.supabase',
    },
  });
  return client;
}

const webReturnUrl = () => `${window.location.origin}/login`;

/** Web: leaves the page for Google (it comes back to /login). Phones: returns the access token. */
export async function startGoogle(): Promise<string | null> {
  const sb = await supabase();
  if (Platform.OS === 'web') {
    const { error } = await sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: webReturnUrl(), queryParams: { prompt: 'select_account' } },
    });
    if (error) throw new Error(error.message);
    return null;
  }
  // Phones: Google in an in-app browser sheet, back to movee://login (exp://…/--/login in Expo Go).
  const redirectTo = Linking.createURL('login');
  const { data, error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
  });
  if (error || !data.url) throw new Error(error?.message ?? "Couldn't open Google sign-in.");
  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return null; // closed it
  const back = new URL(result.url);
  const params = new URLSearchParams(`${back.search.slice(1)}&${back.hash.slice(1)}`);
  const problem = params.get('error_description') || params.get('error');
  if (problem) throw new Error(problem.replace(/\+/g, ' '));
  const code = params.get('code');
  if (!code) throw new Error("Google didn't finish signing in. Try again.");
  const { data: session, error: exchangeError } = await sb.auth.exchangeCodeForSession(code);
  if (exchangeError || !session.session) throw new Error(exchangeError?.message ?? "Google sign-in didn't work.");
  return session.session.access_token;
}

/** Emails a 6-digit code (and a sign-in link, if the email template has one). */
export async function sendEmailCode(email: string): Promise<void> {
  const sb = await supabase();
  const { error } = await sb.auth.signInWithOtp({
    email: email.trim().toLowerCase(),
    options: { shouldCreateUser: true, emailRedirectTo: Platform.OS === 'web' ? webReturnUrl() : undefined },
  });
  if (error) throw new Error(friendly(error.message));
}

export async function verifyEmailCode(email: string, code: string): Promise<string> {
  const sb = await supabase();
  const { data, error } = await sb.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: 'email' });
  if (error || !data.session) throw new Error(friendly(error?.message ?? 'That code didn\'t work.'));
  return data.session.access_token;
}

/**
 * Web, on /login: a sign-in that just came back (Google, or the email's link), if any.
 * Throws with Supabase's message when it came back with an error.
 */
export async function takeReturningSignIn(): Promise<string | null> {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const params = new URLSearchParams(`${window.location.search.slice(1)}&${window.location.hash.slice(1)}`);
  const problem = params.get('error_description') || params.get('error');
  const returning = params.has('code') || params.has('access_token') || !!problem;
  if (!returning) return null;
  const clean = () => window.history.replaceState(null, '', window.location.pathname);
  if (problem) {
    clean();
    throw new Error(problem.replace(/\+/g, ' '));
  }
  const sb = await supabase(); // picks up ?code= and finishes the sign-in
  const { data, error } = await sb.auth.getSession();
  clean();
  if (error) throw new Error(error.message);
  return data.session?.access_token ?? null;
}

/** Forget the Supabase session once Movee has its own (Movee keeps you signed in, not Supabase). */
export async function dropSupabaseSession(): Promise<void> {
  try { await client?.auth.signOut({ scope: 'local' }); } catch {}
}

function friendly(message: string): string {
  if (/expired|invalid/i.test(message) && /otp|token/i.test(message)) {
    return "That code isn't right, or it expired. Check the email or send a new one.";
  }
  if (/rate limit|security purposes/i.test(message)) return 'Too many emails just now. Wait a minute and try again.';
  return message;
}
