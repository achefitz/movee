import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { setHomeTz } from './time';
import type { Theater } from './types';

// Where you go to the movies, kept on the device and shared by every screen: the ZIP you entered,
// the AMC theater you picked from the 10 nearest (null = all of them), and that area's time zone.
export type Place = { zip: string | null; theaterId: string | null; tz: string | null };

/** Used until you enter a ZIP: Times Square, so the Manhattan theaters show. */
export const DEFAULT_ZIP = '10036';

const KEY = 'plusone.place';
const OLD_KEY = 'plusone.theater'; // before ZIPs: just a theater id
let current: Place = { zip: null, theaterId: null, tz: null };
let loaded = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());

function save(next: Place) {
  current = next;
  setHomeTz(next.tz);
  emit();
  AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
}

Promise.all([AsyncStorage.getItem(KEY), AsyncStorage.getItem(OLD_KEY)]).then(([v, old]) => {
  if (loaded) return; // something was set before storage answered
  loaded = true;
  try {
    const p = v ? (JSON.parse(v) as Place) : old ? { zip: null, theaterId: old, tz: null } : null;
    if (p) { current = { zip: p.zip ?? null, theaterId: p.theaterId ?? null, tz: p.tz ?? null }; setHomeTz(current.tz); emit(); }
  } catch { /* ignore a bad value */ }
}).catch(() => {});

/** A new ZIP: clears the theater (it may not be near the new place). */
export function setZip(zip: string) {
  loaded = true;
  save({ zip, theaterId: null, tz: null });
}
export function setTheaterPref(id: string | null) {
  loaded = true;
  save({ ...current, theaterId: id });
}
/** The nearest theater's time zone, once known. */
export function setPlaceTz(tz: string) {
  if (tz !== current.tz) save({ ...current, tz });
}

export function usePlace(): Place {
  return useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => current, () => current);
}

export function useTheaterPref(): [string | null, (id: string | null) => void] {
  return [usePlace().theaterId, setTheaterPref];
}

// ───────── Starred theaters ─────────
// Theaters you like, kept on this device. They're listed first, and stay in your list even if you
// change ZIP and they're no longer among the 10 nearest.
const STAR_KEY = 'plusone.starred';
let starred: Theater[] = [];
let starsLoaded = false;
const starListeners = new Set<() => void>();

AsyncStorage.getItem(STAR_KEY).then((v) => {
  if (starsLoaded || !v) return;
  try { starred = JSON.parse(v) as Theater[]; starListeners.forEach((f) => f()); } catch { /* ignore a bad value */ }
}).catch(() => {});

export function toggleStar(t: Theater) {
  starsLoaded = true;
  starred = starred.some((x) => x.id === t.id) ? starred.filter((x) => x.id !== t.id) : [...starred, t];
  starListeners.forEach((f) => f());
  AsyncStorage.setItem(STAR_KEY, JSON.stringify(starred)).catch(() => {});
}

export function useStarred(): Theater[] {
  return useSyncExternalStore((f) => { starListeners.add(f); return () => starListeners.delete(f); }, () => starred, () => starred);
}
