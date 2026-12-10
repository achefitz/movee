import { router } from 'expo-router';
import { useMe } from '../data/hooks';
import { hasAccount } from './types';

// Joining, starting a group and adding friends need an account (phone number + name).
// Browsing doesn't. If you're signed out we open sign-up, remember what you were doing,
// and finish it once you're in, the way an RSVP on Partiful asks for your number first.
let pending: (() => void) | null = null;

export function useSignedInAction() {
  const me = useMe();
  return (action: () => void) => {
    if (hasAccount(me.data)) return action();
    pending = action;
    router.push('/signup');
  };
}

export function resumeAfterSignup() {
  const run = pending;
  pending = null;
  run?.();
}

export function dropPendingAction() {
  pending = null;
}
