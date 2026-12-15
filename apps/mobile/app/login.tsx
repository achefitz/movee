import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthContext';
import { GoogleSignInButton } from '@/components/GoogleSignInButton';
import { getAuthOptions, startGoogle, takeReturningSignIn } from '@/services/supabaseAuth';
import Colors from '@/constants/colors';

/**
 * Sign in / sign up in one place, like PlusOne: Continue with Google or Use email instead (a 6-digit
 * code), both through Supabase Auth; new people then just pick a username. Plus the old username +
 * password login for existing accounts. On web, Google and the email's link come back here.
 */
export default function WelcomeScreen() {
  const insets = useSafeAreaInsets();
  const { signInWithSupabase } = useAuth();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [emailOn, setEmailOn] = useState(false);

  const finish = useCallback(async (accessToken: string) => {
    const r = await signInWithSupabase(accessToken);
    if (!r.success) setError(r.error ?? "Sign-in didn't work.");
    else if (r.needsUsername) router.push('/choose-username');
    // Signed in: the auth gate moves on by itself.
  }, [signInWithSupabase]);

  useEffect(() => {
    getAuthOptions().then(o => setEmailOn(o.email)).catch(() => {});
    // Back from Google (or the email's sign-in link) on web.
    (async () => {
      try {
        const token = await takeReturningSignIn();
        if (!token) return;
        setBusy(true);
        await finish(token);
      } catch (e) {
        setError(`Sign-in didn't work: ${(e as Error).message}`);
      } finally {
        setBusy(false);
      }
    })();
  }, [finish]);

  const google = async () => {
    setError('');
    setBusy(true);
    try {
      const token = await startGoogle(); // web: the page goes to Google and comes back here
      if (token) await finish(token);
      if (token || Platform.OS !== 'web') setBusy(false);
    } catch (e) {
      setError((e as Error).message || "Google sign-in didn't work.");
      setBusy(false);
    }
  };

  return (
    <LinearGradient colors={['#0A0A0F', '#0D0D20', '#0A0A0F']} style={styles.gradient}>
      <View style={[styles.container, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20 }]}>
        <View style={styles.logoSection}>
          <Text style={styles.logo}>MOVEE</Text>
          <Text style={styles.tagline}>Swipe your way through cinema</Text>
        </View>

        <View style={styles.actions}>
          <GoogleSignInButton onPress={google} busy={busy} />

          {emailOn ? (
            <TouchableOpacity
              style={styles.emailBtn}
              onPress={() => { setError(''); router.push('/email'); }}
              accessibilityRole="button"
            >
              <Ionicons name="mail-outline" size={18} color={Colors.textPrimary} />
              <Text style={styles.emailText}>Use email instead</Text>
            </TouchableOpacity>
          ) : null}

          {error ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={16} color={Colors.skip} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}
        </View>

        <TouchableOpacity
          onPress={() => router.push('/password-login')}
          style={styles.passwordLink}
          accessibilityRole="button"
        >
          <Text style={styles.passwordText}>
            Have a username and password? <Text style={styles.passwordStrong}>Log in</Text>
          </Text>
        </TouchableOpacity>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  gradient: { flex: 1 },
  container: { flex: 1, paddingHorizontal: 24, justifyContent: 'center', gap: 48, maxWidth: 460, width: '100%', alignSelf: 'center' },
  logoSection: { alignItems: 'center', gap: 8 },
  logo: { fontSize: 44, fontWeight: '900', color: Colors.accent, letterSpacing: 5, fontFamily: 'Inter_700Bold' },
  tagline: { fontSize: 15, color: Colors.textSecondary, fontWeight: '500', letterSpacing: 0.3 },
  actions: { gap: 14 },
  emailBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    height: 52, borderRadius: 16, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bgCard,
  },
  emailText: { color: Colors.textPrimary, fontSize: 15, fontWeight: '700' },
  errorBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: 'rgba(231,76,60,0.12)', borderRadius: 10, padding: 10,
    borderWidth: 1, borderColor: 'rgba(231,76,60,0.3)',
  },
  errorText: { color: Colors.skip, fontSize: 13, fontWeight: '500', flex: 1 },
  passwordLink: { alignSelf: 'center', paddingVertical: 8 },
  passwordText: { color: Colors.textSecondary, fontSize: 13, textAlign: 'center' },
  passwordStrong: { color: Colors.accent, fontWeight: '700' },
});
