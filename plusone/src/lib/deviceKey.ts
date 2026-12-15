import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import nacl from 'tweetnacl';
import { Platform } from 'react-native';
import { newDevice, type MyDevice } from './e2eeCore';

// TweetNaCl looks for crypto.getRandomValues, which phones don't have: use the OS's secure random.
nacl.setPRNG((x, n) => { x.set(Crypto.getRandomBytes(n)); });

/**
 * This device's chat key for a user. The secret key stays here: in the Keychain / Keystore on phones,
 * in the browser's storage on web. Lose it (clear the browser, new phone) and messages sent before
 * can't be read on the new device.
 */
const storageKey = (userId: string) => `plusone_e2ee_${userId}`;
const load = (k: string) => (Platform.OS === 'web' ? AsyncStorage.getItem(k) : SecureStore.getItemAsync(k));
const save = (k: string, v: string) => (Platform.OS === 'web' ? AsyncStorage.setItem(k, v) : SecureStore.setItemAsync(k, v));

const cache = new Map<string, Promise<MyDevice>>();

export function getMyDevice(userId: string): Promise<MyDevice> {
  let p = cache.get(userId);
  if (!p) {
    p = (async () => {
      const raw = await load(storageKey(userId));
      if (raw) {
        const d = JSON.parse(raw) as MyDevice;
        if (d.deviceId && d.publicKey && d.secretKey) return d;
      }
      const d = newDevice(Crypto.randomUUID());
      await save(storageKey(userId), JSON.stringify(d));
      return d;
    })();
    p.catch(() => cache.delete(userId));
    cache.set(userId, p);
  }
  return p;
}
