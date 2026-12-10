import { Platform } from 'react-native';
import { Contact, ContactField, requestPermissionsAsync } from 'expo-contacts';
import { backend } from '../data';
import { SAMPLE_CONTACTS } from '../data/mockBackend';
import type { PhoneContact } from './types';

export type ContactsResult =
  | { status: 'ok'; contacts: PhoneContact[]; sample: boolean }
  | { status: 'denied' }
  | { status: 'unavailable' };

/**
 * Reads the phone's address book (names and numbers only) after asking permission.
 * Nothing here leaves the device; matching sends only hashed numbers (see Backend.matchContacts).
 * In a browser there is no address book: the demo shows sample contacts instead.
 */
export async function loadContacts(): Promise<ContactsResult> {
  if (Platform.OS === 'web') {
    return backend.kind === 'mock' ? { status: 'ok', contacts: SAMPLE_CONTACTS, sample: true } : { status: 'unavailable' };
  }
  const perm = await requestPermissionsAsync();
  if (!perm.granted) return { status: 'denied' };
  const rows = await Contact.getAllDetails([ContactField.FULL_NAME, ContactField.PHONES] as const);
  const contacts = rows
    .map((r, i): PhoneContact => ({
      id: String(i),
      name: r.fullName?.trim() || '',
      phones: (r.phones ?? []).map((p) => p.number ?? '').filter(Boolean),
    }))
    .filter((c) => c.name && c.phones.length)
    .sort((a, b) => a.name.localeCompare(b.name));
  return { status: 'ok', contacts, sample: false };
}
