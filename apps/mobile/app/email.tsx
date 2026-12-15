import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, ActivityIndicator,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthContext';
import { sendEmailCode, verifyEmailCode } from '@/services/supabaseAuth';
import Colors from '@/constants/colors';

/** Use email instead: email → 6-digit code → (new people) pick a username. */
export default function EmailScreen() {
  const insets = useSafeAreaInsets();
  const { signInWithSupabase } = useAuth();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);

  const send = async () => {
    setError('');
    setNote('');
    const e = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return setError('Enter a valid email address.');
    setLoading(true);
    try {
      await sendEmailCode(e);
    } catch (err) {
      setLoading(false);
      return setError((err as Error).message || "Couldn't send the code.");
    }
    setLoading(false);
    if (sentTo) setNote('Sent a new code.');
    setSentTo(e);
    setCode('');
  };

  const verify = async (value = code) => {
    if (!sentTo) return;
    setError('');
    if (!/^\d{6}$/.test(value)) return setError('Enter the 6-digit code from the email.');
    setLoading(true);
    let r: { success: boolean; error?: string; needsUsername?: boolean };
    try {
      r = await signInWithSupabase(await verifyEmailCode(sentTo, value));
    } catch (err) {
      r = { success: false, error: (err as Error).message };
    }
    setLoading(false);
    if (!r.success) return setError(r.error ?? 'That code didn\'t work.');
    if (r.needsUsername) router.replace('/choose-username');
  };

  const onCode = (t: string) => {
    const digits = t.replace(/\D/g, '').slice(0, 6);
    setCode(digits);
    if (digits.length === 6) verify(digits);
  };

  return (
    <LinearGradient colors={['#0A0A0F', '#0D0D20', '#0A0A0F']} style={styles.gradient}>
      <KeyboardAvoidingView
        style={[styles.container, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20 }]}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={styles.card}>
          <TouchableOpacity
            onPress={() => (sentTo ? setSentTo(null) : router.canGoBack() ? router.back() : router.replace('/login'))}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel="Back"
          >
            <Ionicons name="chevron-back" size={18} color={Colors.textSecondary} />
            <Text style={styles.backText}>{sentTo ? 'Change email' : 'Back'}</Text>
          </TouchableOpacity>

          {!sentTo ? (
            <>
              <Text style={styles.title}>Continue with email</Text>
              <Text style={styles.sub}>We'll email you a 6-digit code. No password needed.</Text>
              <View style={styles.inputRow}>
                <Ionicons name="mail-outline" size={18} color={Colors.textMuted} style={{ marginRight: 8 }} />
                <TextInput
                  style={styles.input}
                  placeholder="you@example.com"
                  placeholderTextColor={Colors.textMuted}
                  value={email}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                  keyboardType="email-address"
                  textContentType="emailAddress"
                  returnKeyType="send"
                  onSubmitEditing={send}
                  autoFocus
                />
              </View>
            </>
          ) : (
            <>
              <Text style={styles.title}>Check your email</Text>
              <Text style={styles.sub}>
                Enter the 6-digit code we sent to <Text style={styles.strong}>{sentTo}</Text>, or tap the link in
                the email. It can take a minute; check spam too.
              </Text>
              <TextInput
                style={styles.codeInput}
                placeholder="000000"
                placeholderTextColor={Colors.textMuted}
                value={code}
                onChangeText={onCode}
                keyboardType="number-pad"
                autoComplete="one-time-code"
                textContentType="oneTimeCode"
                maxLength={6}
                autoFocus
                accessibilityLabel="6-digit code"
              />
            </>
          )}

          {error ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={16} color={Colors.skip} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : note ? <Text style={styles.note}>{note}</Text> : null}

          <TouchableOpacity
            style={[styles.primaryBtn, loading && { opacity: 0.6 }]}
            onPress={() => (sentTo ? verify() : send())}
            disabled={loading}
            activeOpacity={0.85}
            accessibilityRole="button"
          >
            {loading ? <ActivityIndicator color="#000" /> : (
              <Text style={styles.primaryText}>{sentTo ? 'Continue' : 'Send code'}</Text>
            )}
          </TouchableOpacity>

          {sentTo ? (
            <TouchableOpacity onPress={send} disabled={loading} style={styles.resend} accessibilityRole="button">
              <Text style={styles.resendText}>Didn't get it? Send a new code</Text>
            </TouchableOpacity>
          ) : null}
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
  strong: { color: Colors.textPrimary, fontWeight: '700' },
  inputRow: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.bgElevated, borderRadius: 12,
    borderWidth: 1, borderColor: Colors.border, paddingHorizontal: 12, height: 50,
  },
  input: { flex: 1, color: Colors.textPrimary, fontSize: 15, fontWeight: '500' },
  codeInput: {
    backgroundColor: Colors.bgElevated, borderRadius: 12, borderWidth: 1, borderColor: Colors.border,
    height: 60, color: Colors.textPrimary, fontSize: 28, fontWeight: '800', letterSpacing: 10, textAlign: 'center',
  },
  errorBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(231,76,60,0.12)',
    borderRadius: 10, padding: 10, borderWidth: 1, borderColor: 'rgba(231,76,60,0.3)',
  },
  errorText: { color: Colors.skip, fontSize: 13, fontWeight: '500', flex: 1 },
  note: { color: Colors.like, fontSize: 13, fontWeight: '600' },
  primaryBtn: { backgroundColor: Colors.accent, borderRadius: 14, height: 52, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  primaryText: { color: '#000', fontSize: 16, fontWeight: '800' },
  resend: { alignSelf: 'center', paddingVertical: 6 },
  resendText: { color: Colors.accent, fontSize: 13, fontWeight: '700' },
});
