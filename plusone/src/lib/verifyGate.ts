import { router } from 'expo-router';
import { useMe } from '../data/hooks';

// Joining or starting a group needs a verified account. If you aren't verified yet we open
// the verification flow and remember what you were doing, then finish it when you're done,
// the way the prototype resumes "Join group" after verification.
let pending: (() => void) | null = null;

export function useVerifiedAction() {
  const me = useMe();
  return (action: () => void) => {
    if (me.data?.verificationStatus === 'verified') return action();
    pending = action;
    router.push('/verify');
  };
}

export function resumeAfterVerify() {
  const run = pending;
  pending = null;
  run?.();
}

export function dropPendingAction() {
  pending = null;
}
