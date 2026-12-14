import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

// The AMC theater picked on the Movies tab (null = all). Kept on the device, shared by every screen.
const KEY = 'plusone.theater';
let current: string | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());

AsyncStorage.getItem(KEY).then((v) => {
  if (v && current === null) { current = v; emit(); }
}).catch(() => {});

export function setTheaterPref(id: string | null) {
  current = id;
  emit();
  (id ? AsyncStorage.setItem(KEY, id) : AsyncStorage.removeItem(KEY)).catch(() => {});
}

export function useTheaterPref(): [string | null, (id: string | null) => void] {
  const id = useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => current, () => current);
  return [id, setTheaterPref];
}
