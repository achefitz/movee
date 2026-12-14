import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, ActivityIndicator,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthContext';
import Colors from '@/constants/colors';

/** Last step for new Google / email sign-ups: pick a username (prefilled with a free suggestion). */
export default function ChooseUsernameScreen() {
  const insets = useSafeAreaInsets();
  const { user, pendingSignup, checkUsername, completeSignup, cancelPendingSignup } = useAuth();
  const [username, setUsername] = useState(pendingSignup?.suggestion ?? '@');
  const [status, setStatus] = useState<{ checking: boolean; available?: boolean; error?: string }>({ checking: false });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Nothing pending (page reloaded, or it timed out): back to the start.
  useEffect(() => {
    if (!pendingSignup && !user) router.replace('/login');
  }, [pendingSignup, user]);

  // Live availability, 300 ms after typing stops.
  const seq = useRef(0);
  useEffect(() => {
    const name = username.trim();
    if (name.length < 2) return setStatus({ checking: false });
    const n = ++seq.current;
    setStatus({ checking: true });
    const t = setTimeout(async () => {
      const r = await checkUsername(name);
      if (n === seq.current) setStatus({ checking: false, available: r.available, error: r.error });
    }, 300);
    return () => clearTimeout(t);
  }, [username, checkUsername]);

  const onChange = (text: string) => setUsername('@' + text.replace(/@/g, '').replace(/\s/g, '_'));

  const submit = async () => {
    setError('');
    if (username.trim().length < 2) return setError('Pick a username.');
    setLoading(true);
    const r = await completeSignup(username.trim());
    setLoading(false);
    if (!r.success) setError(r.error ?? 'Something went wrong.');
    // Success: signed in; the auth gate takes them to onboarding.
  };

  const back = () => {
    cancelPendingSignup();
    router.replace('/login');
  };

  const hint = status.checking ? null
    : status.available ? { text: 'Available', color: Colors.like, icon: 'checkmark-circle' as const }
    : status.error ? { text: status.error, color: Colors.skip, icon: 'close-circle' as const }
    : null;

  return (
    <LinearGradient colors={['#0A0A0F', '#0D0D20', '#0A0A0F']} style={styles.gradient}>
      <KeyboardAvoidingView
        style={[styles.container, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20 }]}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={styles.card}>
          <TouchableOpacity onPress={back} style={styles.backBtn} accessibilityRole="button" accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={18} color={Colors.textSecondary} />
            <Text style={styles.backText}>Back</Text>
          </TouchableOpacity>
          <Text style={styles.title}>Pick a username</Text>
          <Text style={styles.sub}>It's how friends find you. Letters, numbers and underscores.</Text>

          <View style={[styles.inputRow, hint && { borderColor: hint.color }]}>
            <TextInput
              style={styles.input}
              value={username}
              onChangeText={onChange}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="username-new"
              maxLength={31}
              returnKeyType="done"
              onSubmitEditing={submit}
              autoFocus
              accessibilityLabel="Username"
            />
            {status.checking ? <ActivityIndicator size="small" color={Colors.textMuted} /> : null}
            {hint ? <Ionicons name={hint.icon} size={18} color={hint.color} /> : null}
          </View>
          {hint ? <Text style={[styles.hint, { color: hint.color }]}>{hint.text}</Text> : null}

          {error ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={16} color={Colors.skip} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <TouchableOpacity
            style={[styles.primaryBtn, (loading || status.available === false) && { opacity: 0.6 }]}
            onPress={submit}
            disabled={loading || status.available === false}
            activeOpacity={0.85}
            accessibilityRole="button"
          >
            {loading ? <ActivityIndicator color="#000" /> : <Text style={styles.primaryText}>Let's go</Text>}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  gradient: { flex: 1 },
  container: { flex: 1, paddingHorizontal: 24, justifyContent: 'center', maxWidth: 460, width: '100%', alignSelf: 'center' },
  card: { backgroundColor: Colors.bgCard, borderRadius: 24, padding: 24, borderWidth: 1, borderColor: Colors.border, gap: 14 },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start', marginLeft: -4 },
  backText: { color: Colors.textSecondary, fontSize: 13, fontWeight: '600' },
  title: { fontSize: 22, fontWeight: '800', color: Colors.textPrimary, fontFamily: 'Inter_700Bold' },
  sub: { fontSize: 14, color: Colors.textSecondary, lineHeight: 20 },
  inputRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.bgElevated, borderRadius: 12,
    borderWidth: 1, borderColor: Colors.border, paddingHorizontal: 14, height: 54,
  },
  // minWidth 0 lets the web input shrink so the status icon stays inside the box.
  input: { flex: 1, minWidth: 0, color: Colors.textPrimary, fontSize: 17, fontWeight: '700', ...(Platform.OS === 'web' ? { outlineStyle: 'none' } as object : {}) },
  hint: { fontSize: 13, fontWeight: '600', marginTop: -6 },
  errorBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(231,76,60,0.12)',
    borderRadius: 10, padding: 10, borderWidth: 1, borderColor: 'rgba(231,76,60,0.3)',
  },
  errorText: { color: Colors.skip, fontSize: 13, fontWeight: '500', flex: 1 },
  primaryBtn: { backgroundColor: Colors.accent, borderRadius: 14, height: 52, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  primaryText: { color: '#000', fontSize: 16, fontWeight: '800' },
});
