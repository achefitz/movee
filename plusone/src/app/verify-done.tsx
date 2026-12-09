import { Redirect } from 'expo-router';

// Persona's hosted flow redirects to plusone://verify-done when it finishes. The auth session
// usually catches that first; if the OS routes it into the app instead, go back to verification.
export default function VerifyDone() {
  return <Redirect href="/verify" />;
}
