import type { Backend } from './backend';
import { createApiBackend } from './apiBackend';
import { mockBackend } from './mockBackend';

/**
 * The PlusOne server (server/, on Neon) when built with EXPO_PUBLIC_BACKEND=api — `npm run build:web`
 * does that. EXPO_PUBLIC_API_URL points a phone build at the server; the web build uses its own origin.
 * Otherwise the in-memory demo with sample people.
 */
const useApi = process.env.EXPO_PUBLIC_BACKEND === 'api' || !!process.env.EXPO_PUBLIC_API_URL;
export const backend: Backend = useApi
  ? createApiBackend((process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/$/, ''))
  : mockBackend;

export { friendlyError } from './backend';
