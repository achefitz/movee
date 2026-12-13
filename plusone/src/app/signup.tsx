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
import { color, font } from '../lib/theme';
import { hasAccount } from '../lib/types';

const CODE_LENGTH = 6;
const looksLikeEmail = (v: string) => /^\S+@\S+\.\S+$/.test(v.trim());

/**
 * Sign up or sign in with your email, no password: your email, the code we send you, your name.
 * Returning people skip the name step. Whatever sent you here (Join, Start a group, a friend's
 * link…) carries on once you're in.
 */
export default function SignupScreen() {
  const qc = useQueryClient();
  const toast = useToast();
  const me = useMe();

  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [busy, setBusy] = useState(false);
  const done = useRef(false);

  const signedIn = !!me.data?.email;
  const step: 'email' | 'code' | 'name' = signedIn ? 'name' : sentTo ? 'code' : 'email';

  const finish = (welcome: string) => {
    if (done.current) return;
    done.current = true;
    qc.invalidateQueries();
    if (router.canGoBack()) router.back(); else router.replace('/');
    toast(welcome);
    // Let the modal close before resuming the join / start-group that sent us here.
    setTimeout(resumeAfterSignup, 350);
  };

  // Someone signing back in already has a name: nothing more to ask.
  useEffect(() => {
    if (hasAccount(me.data)) finish(`Welcome back, ${me.data!.firstName}`);
  }, [me.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) { toast(friendlyError(e)); } finally { setBusy(false); }
  };

  const sendCode = (to = email.trim().toLowerCase()) => {
    if (!looksLikeEmail(to)) return toast('Enter your email');
    run(async () => { await backend.sendEmailCode(to); setSentTo(to); setCode(''); });
  };
  const confirm = (c: string) => run(async () => {
    await backend.confirmEmailCode(sentTo!, c);
    await qc.invalidateQueries({ queryKey: qk.me });
  });
  const onCode = (v: string) => {
    const c = v.replace(/\D/g, '').slice(0, CODE_LENGTH);
    setCode(c);
    if (c.length === CODE_LENGTH && !busy) confirm(c); // no button needed once the code is in
  };
  const saveName = () => {
    if (!first.trim()) return toast('Enter your first name');
    run(async () => {
      await backend.setName(first, last);
      await qc.invalidateQueries({ queryKey: qk.me });
      finish(`You’re in, ${first.trim().split(' ')[0]}!`);
    });
  };

  if (me.isPending) return <Screen><Loading /></Screen>;

  return (
    <Screen keyboard>
      <BackButton label="Cancel" onPress={dropPendingAction} />

      {step === 'email' && (
        <>
          <H1 style={s.title}>What’s your email?</H1>
          <Sub>We’ll email you a code to sign in. No password needed.</Sub>
          <TextInput value={email} onChangeText={setEmail} inputMode="email" autoComplete="email" textContentType="emailAddress"
            autoCapitalize="none" autoCorrect={false} autoFocus placeholder="you@example.com" placeholderTextColor={color.mute}
            style={[s.input, s.big]} accessibilityLabel="Email" onSubmitEditing={() => sendCode()} returnKeyType="next" />
          <Button label="Send code" loading={busy} onPress={() => sendCode()} disabled={!looksLikeEmail(email)} style={s.cta} />
          <Note>New here? This creates your account. Your email is never shown to anyone.</Note>
        </>
      )}

      {step === 'code' && (
        <>
          <H1 style={s.title}>Check your email</H1>
          <Sub>Enter the {CODE_LENGTH}-digit code we sent to {sentTo}. It can take a minute; check spam too.</Sub>
          <TextInput value={code} onChangeText={onCode} inputMode="numeric" autoComplete="one-time-code"
            textContentType="oneTimeCode" autoFocus maxLength={CODE_LENGTH} placeholder="••••••" placeholderTextColor={color.mute}
            style={[s.input, s.code]} accessibilityLabel="Sign-in code" editable={!busy} />
          {busy && <Loading />}
          <View style={s.row}>
            <Button compact variant="ghost" label="Send a new code" onPress={() => sendCode(sentTo!)} />
            <Button compact variant="ghost" label="Change email" onPress={() => { setSentTo(null); setCode(''); }} />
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

      {backend.kind === 'mock' && step !== 'name' && <Note>Demo: any email and any 6-digit code work.</Note>}
    </Screen>
  );
}

const s = StyleSheet.create({
  title: { marginTop: 28 },
  input: {
    backgroundColor: color.field, borderWidth: 1, borderColor: color.line, borderRadius: 12, paddingHorizontal: 14,
    minHeight: 52, fontSize: 17, color: color.ink, fontFamily: font.regular,
  },
  big: { marginTop: 18, fontSize: 19, fontFamily: font.semibold },
  code: { marginTop: 18, fontSize: 28, letterSpacing: 10, textAlign: 'center', fontFamily: font.semibold },
  cta: { marginTop: 16 },
  row: { flexDirection: 'row', gap: 8, marginTop: 14, justifyContent: 'center' },
  hint: { color: color.mute, fontFamily: font.regular, fontSize: 13, marginTop: 8 },
});
