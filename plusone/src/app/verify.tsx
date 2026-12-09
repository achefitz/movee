import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import * as ExpoLinking from 'expo-linking';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Screen } from '../components/Screen';
import { useToast } from '../components/Toast';
import { BackButton, Button, H1, Note, Sub } from '../components/ui';
import { backend } from '../data';
import { qk } from '../data/hooks';
import { color, font } from '../lib/theme';
import { dropPendingAction, resumeAfterVerify } from '../lib/verifyGate';

/** US numbers only for v1 (NYC launch). Returns E.164 or null. */
function toE164(input: string) {
  const d = input.replace(/\D/g, '');
  if (d.length === 10) return `+1${d}`;
  if (d.length === 11 && d.startsWith('1')) return `+${d}`;
  return null;
}

/**
 * Three steps, matching the prototype's progress bar:
 *  1. Phone: Supabase phone OTP (this is also sign-in).
 *  2. ID + selfie: Persona's hosted flow does both in one pass, and checks 18+.
 *  3. Review: we wait for Persona's webhook to mark the account verified.
 */
export default function VerifyScreen() {
  const qc = useQueryClient();
  const toast = useToast();
  const me = useQuery({
    queryKey: qk.me,
    queryFn: () => backend.getMe(),
    refetchInterval: (q) => (q.state.data?.verificationStatus === 'pending' ? 2000 : false),
  });

  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const status = me.data?.verificationStatus ?? 'unverified';
  const step = !me.data?.phoneVerified ? 0 : status === 'verified' ? 3 : status === 'pending' ? 2 : 1;

  const run = async (fn: () => Promise<void>, fail: string) => {
    setBusy(true);
    try { await fn(); } catch { toast(fail); } finally { setBusy(false); }
  };

  const sendCode = () => {
    const e164 = toE164(phone);
    if (!e164) return toast('Enter a 10-digit US number');
    run(async () => { await backend.sendPhoneCode(e164); setCodeSent(true); }, 'Couldn’t send a code. Check the number.');
  };
  const confirmCode = () => run(async () => {
    await backend.confirmPhoneCode(toE164(phone)!, code.trim());
    await qc.invalidateQueries({ queryKey: qk.me });
  }, 'That code didn’t work. Try again.');

  const startId = () => run(async () => {
    const { url } = await backend.startIdCheck();
    if (url) await WebBrowser.openAuthSessionAsync(url, ExpoLinking.createURL('/verify-done'));
    await qc.invalidateQueries({ queryKey: qk.me });
  }, 'Couldn’t start the ID check. Try again.');

  const finish = () => {
    qc.invalidateQueries();
    if (router.canGoBack()) router.back(); else router.replace('/');
    // Let the modal close before resuming the join / start-group that sent us here.
    setTimeout(resumeAfterVerify, 350);
  };

  if (step === 3) {
    return (
      <Screen>
        <Text style={s.big}>✅</Text>
        <H1 style={s.center}>You’re verified</H1>
        <Sub style={[s.center, { marginBottom: 20 }]}>Your profile now shows the verified badge.</Sub>
        <Button label="Continue" onPress={finish} />
      </Screen>
    );
  }

  const STEPS = [
    { icon: '📱', title: 'Confirm your phone', body: 'We text you a 6-digit code. Your number is never shown to other members.' },
    { icon: '🪪', title: 'Scan your ID and take a selfie', body: 'Photo of a driver’s license or passport, then a quick selfie so we can match them. You must be 18 or older.' },
    { icon: '🤳', title: 'Checking your ID', body: 'This usually takes under a minute. You can keep browsing; we’ll update your profile when it’s done.' },
  ];
  const cur = STEPS[step];

  return (
    <Screen keyboard>
      <BackButton label="Cancel" onPress={dropPendingAction} />
      <View style={s.steps}>{[0, 1, 2].map((i) => <View key={i} style={[s.step, i <= step && s.stepOn]} />)}</View>
      <Sub>Step {step + 1} of 3 · Every member is verified</Sub>
      <Text style={s.big}>{cur.icon}</Text>
      <H1 style={s.center}>{cur.title}</H1>
      <Sub style={[s.center, { marginTop: 8, marginBottom: 24 }]}>{cur.body}</Sub>

      {step === 0 && !codeSent && (
        <>
          <TextInput value={phone} onChangeText={setPhone} inputMode="tel" autoComplete="tel" textContentType="telephoneNumber"
            placeholder="(212) 555-0147" placeholderTextColor={color.mute} style={s.input} accessibilityLabel="Phone number" />
          <Button label="Send code" loading={busy} onPress={sendCode} style={{ marginTop: 14 }} />
        </>
      )}
      {step === 0 && codeSent && (
        <>
          <TextInput value={code} onChangeText={setCode} inputMode="numeric" autoComplete="one-time-code" textContentType="oneTimeCode"
            maxLength={6} placeholder="6-digit code" placeholderTextColor={color.mute} style={[s.input, s.code]} accessibilityLabel="Verification code" />
          <Button label="Confirm" loading={busy} onPress={confirmCode} style={{ marginTop: 14 }} disabled={code.trim().length !== 6} />
          <Button label="Use a different number" variant="ghost" style={{ marginTop: 10 }} onPress={() => { setCodeSent(false); setCode(''); }} />
        </>
      )}
      {step === 1 && (
        <>
          {status === 'rejected' && (
            <Text style={s.warn}>We couldn’t verify your ID. Make sure the photo is sharp and you’re 18 or older, then try again.</Text>
          )}
          <Button label="Scan ID" loading={busy} onPress={startId} />
        </>
      )}
      {step === 2 && <ActivityIndicator color={color.ink} />}

      <Note>{backend.kind === 'mock'
        ? 'Demo: any number and any 6-digit code work; the ID check is simulated.'
        : 'ID checks are handled by Persona. PlusOne never stores your ID photo or birthdate.'}</Note>
    </Screen>
  );
}

const s = StyleSheet.create({
  steps: { flexDirection: 'row', gap: 6, marginVertical: 16 },
  step: { flex: 1, height: 5, borderRadius: 9, backgroundColor: color.line },
  stepOn: { backgroundColor: color.acc },
  big: { fontSize: 56, textAlign: 'center', marginTop: 30, marginBottom: 10 },
  center: { textAlign: 'center' },
  input: {
    backgroundColor: color.field, borderWidth: 1, borderColor: color.line, borderRadius: 12, paddingHorizontal: 12,
    minHeight: 46, fontSize: 16, color: color.ink, fontFamily: font.regular,
  },
  code: { fontSize: 22, letterSpacing: 6, textAlign: 'center' },
  warn: { color: color.acc, fontFamily: font.regular, fontSize: 14, textAlign: 'center', marginBottom: 14 },
});
