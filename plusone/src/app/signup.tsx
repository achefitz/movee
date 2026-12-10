import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Screen } from '../components/Screen';
import { useToast } from '../components/Toast';
import { BackButton, Button, H1, Loading, Note, Sub } from '../components/ui';
import { backend, friendlyError } from '../data';
import { qk, useMe } from '../data/hooks';
import { dropPendingAction, resumeAfterSignup } from '../lib/authGate';
import { formatPhoneInput, normalizePhone } from '../lib/phone';
import { color, font } from '../lib/theme';
import { hasAccount } from '../lib/types';

/**
 * Sign up or sign in, Partiful style: your number, the code we text you, your name. No password.
 * Returning people skip the name step. Whatever sent you here (Join, Start a group…) resumes after.
 */
export default function SignupScreen() {
  const qc = useQueryClient();
  const toast = useToast();
  const me = useMe();

  const [phone, setPhone] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [busy, setBusy] = useState(false);
  const done = useRef(false);

  const signedIn = !!me.data?.phoneVerified;
  const step: 'phone' | 'code' | 'name' = signedIn ? 'name' : sentTo ? 'code' : 'phone';

  const finish = (welcome?: string) => {
    if (done.current) return;
    done.current = true;
    qc.invalidateQueries();
    if (router.canGoBack()) router.back(); else router.replace('/');
    if (welcome) toast(welcome);
    // Let the modal close before resuming the join / start-group that sent us here.
    setTimeout(resumeAfterSignup, 350);
  };

  // Someone signing back in already has a name: nothing more to ask.
  useEffect(() => {
    if (hasAccount(me.data)) finish(`Welcome back, ${me.data!.firstName}`);
  }, [me.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (fn: () => Promise<void>, fallback: string) => {
    setBusy(true);
    try { await fn(); } catch (e) { const m = friendlyError(e); toast(m.startsWith('Something') ? fallback : m); } finally { setBusy(false); }
  };

  const sendCode = (to = normalizePhone(phone)) => {
    if (!to) return toast('Enter a 10-digit US number');
    run(async () => { await backend.sendPhoneCode(to); setSentTo(to); setCode(''); }, 'Couldn’t send a code. Check the number.');
  };
  const confirm = (c: string) => run(async () => {
    await backend.confirmPhoneCode(sentTo!, c);
    await qc.invalidateQueries({ queryKey: qk.me });
  }, 'That code didn’t work. Try again.');
  const onCode = (v: string) => {
    const c = v.replace(/\D/g, '').slice(0, 6);
    setCode(c);
    if (c.length === 6 && !busy) confirm(c); // like Partiful: no button needed once the code is in
  };
  const saveName = () => {
    if (!first.trim()) return toast('Enter your first name');
    run(async () => {
      await backend.setName(first, last);
      await qc.invalidateQueries({ queryKey: qk.me });
      finish(`You’re in, ${first.trim().split(' ')[0]}!`);
    }, 'Couldn’t save your name. Try again.');
  };

  if (me.isPending) return <Screen><Loading /></Screen>;

  return (
    <Screen keyboard>
      <BackButton label="Cancel" onPress={dropPendingAction} />

      {step === 'phone' && (
        <>
          <H1 style={s.title}>What’s your number?</H1>
          <Sub>We’ll text you a code to sign in. No password needed.</Sub>
          <TextInput value={phone} onChangeText={(v) => setPhone(formatPhoneInput(v))} inputMode="tel" autoComplete="tel"
            textContentType="telephoneNumber" autoFocus placeholder="(212) 555-0147" placeholderTextColor={color.mute}
            style={[s.input, s.big]} accessibilityLabel="Phone number" onSubmitEditing={() => sendCode()} returnKeyType="next" />
          <Button label="Send code" loading={busy} onPress={() => sendCode()} disabled={!normalizePhone(phone)} style={s.cta} />
          <Note>Your number is never shown to anyone. Message and data rates may apply.</Note>
        </>
      )}

      {step === 'code' && (
        <>
          <H1 style={s.title}>Enter the code</H1>
          <Sub>Sent to {phone}.</Sub>
          <TextInput value={code} onChangeText={onCode} inputMode="numeric" autoComplete="one-time-code"
            textContentType="oneTimeCode" autoFocus maxLength={6} placeholder="••••••" placeholderTextColor={color.mute}
            style={[s.input, s.code]} accessibilityLabel="Verification code" editable={!busy} />
          {busy && <Loading />}
          <View style={s.row}>
            <Button compact variant="ghost" label="Resend code" onPress={() => sendCode(sentTo!)} />
            <Button compact variant="ghost" label="Change number" onPress={() => { setSentTo(null); setCode(''); }} />
          </View>
        </>
      )}

      {step === 'name' && (
        <>
          <H1 style={s.title}>What’s your name?</H1>
          <Sub>This is how friends and groups will see you.</Sub>
          <TextInput value={first} onChangeText={setFirst} autoComplete="given-name" textContentType="givenName" autoFocus
            placeholder="First name" placeholderTextColor={color.mute} style={[s.input, { marginTop: 18 }]} maxLength={40}
            accessibilityLabel="First name" returnKeyType="next" />
          <TextInput value={last} onChangeText={setLast} autoComplete="family-name" textContentType="familyName"
            placeholder="Last name" placeholderTextColor={color.mute} style={[s.input, { marginTop: 10 }]} maxLength={40}
            accessibilityLabel="Last name" onSubmitEditing={saveName} returnKeyType="done" />
          <Text style={s.hint}>Only your last initial is shown{first.trim() ? `: ${first.trim().split(' ')[0]}${last.trim() ? ` ${last.trim()[0].toUpperCase()}.` : ''}` : '.'}</Text>
          <Button label="Done" loading={busy} onPress={saveName} disabled={!first.trim()} style={s.cta} />
        </>
      )}

      {backend.kind === 'mock' && step !== 'name' && <Note>Demo: any number and any 6-digit code work.</Note>}
    </Screen>
  );
}

const s = StyleSheet.create({
  title: { marginTop: 28 },
  input: {
    backgroundColor: color.field, borderWidth: 1, borderColor: color.line, borderRadius: 12, paddingHorizontal: 14,
    minHeight: 52, fontSize: 17, color: color.ink, fontFamily: font.regular,
  },
  big: { marginTop: 18, fontSize: 22, fontFamily: font.semibold },
  code: { marginTop: 18, fontSize: 28, letterSpacing: 10, textAlign: 'center', fontFamily: font.semibold },
  cta: { marginTop: 16 },
  row: { flexDirection: 'row', gap: 8, marginTop: 14, justifyContent: 'center' },
  hint: { color: color.mute, fontFamily: font.regular, fontSize: 13, marginTop: 8 },
});
