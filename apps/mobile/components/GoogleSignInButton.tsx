import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Google from 'expo-auth-session/providers/google';
import Svg, { Path } from 'react-native-svg';

/**
 * "Continue with Google". Gets a Google ID token (popup on web, system browser sheet on phones)
 * and hands it to `onIdToken`; the server checks it.
 *
 * Client ids (Google Cloud → APIs & Services → Credentials):
 *   EXPO_PUBLIC_GOOGLE_CLIENT_ID          web (the website and `expo start --web`)
 *   EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID      iOS app (needs a development/production build, not Expo Go)
 *   EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID  Android app (same)
 * Without the id for this platform the button still shows, and says it isn't set up yet.
 */

const WEB_ID = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
const IOS_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
const ANDROID_ID = process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID;
const configured = !!Platform.select({ web: WEB_ID, ios: IOS_ID, android: ANDROID_ID });

type Props = {
  onIdToken: (idToken: string) => void;
  onError: (message: string) => void;
  busy?: boolean;
};

export function GoogleSignInButton(props: Props) {
  if (!configured) {
    return (
      <Button
        busy={false}
        onPress={() => props.onError("Google sign-in isn't set up yet. Use another way below for now.")}
      />
    );
  }
  return <ConfiguredButton {...props} />;
}

function ConfiguredButton({ onIdToken, onError, busy }: Props) {
  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    webClientId: WEB_ID,
    iosClientId: IOS_ID,
    androidClientId: ANDROID_ID,
    selectAccount: true,
    // The popup comes back to /login, where the root layout closes it (maybeCompleteAuthSession).
    ...(Platform.OS === 'web' && typeof window !== 'undefined' ? { redirectUri: `${window.location.origin}/login` } : {}),
  });

  // Hand each result over once.
  const handled = useRef<unknown>(null);
  useEffect(() => {
    if (!response || handled.current === response) return;
    handled.current = response;
    if (response.type === 'success') {
      const token = response.params.id_token || response.authentication?.idToken;
      if (token) onIdToken(token);
      else onError("Google didn't send back a sign-in. Try again.");
    } else if (response.type === 'error') {
      onError(response.error?.message || "Google sign-in didn't work. Try again.");
    }
    // 'cancel' / 'dismiss': they closed the window, nothing to say.
  }, [response, onIdToken, onError]);

  return <Button busy={!!busy} disabled={!request} onPress={() => { promptAsync().catch(() => onError("Couldn't open Google sign-in.")); }} />;
}

function Button({ onPress, busy, disabled }: { onPress: () => void; busy: boolean; disabled?: boolean }) {
  return (
    <TouchableOpacity
      style={[styles.btn, (busy || disabled) && styles.dim]}
      onPress={onPress}
      disabled={busy || disabled}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel="Continue with Google"
    >
      {busy ? <ActivityIndicator color="#1F1F1F" /> : (
        <View style={styles.row}>
          <GoogleG />
          <Text style={styles.text}>Continue with Google</Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

/** Google's "G" mark, as their sign-in button guidelines ask. */
function GoogleG() {
  return (
    <Svg width={22} height={22} viewBox="0 0 48 48">
      <Path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <Path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <Path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <Path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  btn: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    height: 60,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  dim: { opacity: 0.6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  text: { color: '#1F1F1F', fontSize: 17, fontWeight: '700', letterSpacing: 0.2 },
});
