import type { Backend } from './backend';
import { mockBackend } from './mockBackend';
import { createSupabaseBackend } from './supabaseBackend';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

/** Real Supabase when the env vars are set; otherwise the in-memory demo. */
export const backend: Backend = url && key ? createSupabaseBackend(url, key) : mockBackend;

export { friendlyError } from './backend';
