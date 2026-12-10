import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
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

const MIN_PASSWORD = 8;
const looksLikeEmail = (v: string) => /^\S+@\S+\.\S+$/.test(v.trim());

/**
 * Create an account (name, email, password) or sign in. Whatever sent you here
 * (Join, Start a group, a friend's link…) carries on once you're in.
 */
export default function SignupScreen() {
  const qc = useQueryClient();
  const toast = useToast();
  const me = useMe();

  const [mode, setMode] = useState<'signup' | 'signin'>('signup');
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [pwFocus, setPwFocus] = useState(false);
  const [busy, setBusy] = useState(false);
  const done = useRef(false);

  // Signed in but never gave a name (an account made before names were asked up front).
  const needsName = !!me.data?.email && !me.data.firstName;

  const finish = (welcome: string) => {
    if (done.current) return;
    done.current = true;
    qc.invalidateQueries();
    if (router.canGoBack()) router.back(); else router.replace('/');
    toast(welcome);
    // Let the modal close before resuming the join / start-group that sent us here.
    setTimeout(resumeAfterSignup, 350);
  };

  useEffect(() => {
    if (hasAccount(me.data)) finish(`Welcome, ${me.data!.firstName}`);
  }, [me.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: qk.me });
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const firstName = first.trim().split(' ')[0];
  const ready = mode === 'signin'
    ? looksLikeEmail(email) && password.length > 0
    : !!first.trim() && looksLikeEmail(email) && password.length >= MIN_PASSWORD;

  const submit = () => {
    if (!ready || busy) return;
    if (mode === 'signin') return run(() => backend.signIn(email, password));
    run(() => backend.signUp({ email, password, first, last }));
  };
  const saveName = () => first.trim() && run(() => backend.setName(first, last));

  if (me.isPending) return <Screen><Loading /></Screen>;

  const nameFields = (
    <>
      <TextInput value={first} onChangeText={setFirst} autoComplete="given-name" textContentType="givenName"
        placeholder="First name" placeholderTextColor={color.mute} style={[s.input, { marginTop: 18 }]} maxLength={40}
        accessibilityLabel="First name" returnKeyType="next" />
      <TextInput value={last} onChangeText={setLast} autoComplete="family-name" textContentType="familyName"
        placeholder="Last name" placeholderTextColor={color.mute} style={[s.input, s.gap]} maxLength={40}
        accessibilityLabel="Last name" returnKeyType="next" />
      <Text style={s.hint}>Only your last initial is shown{firstName ? `: ${firstName}${last.trim() ? ` ${last.trim()[0].toUpperCase()}.` : ''}` : '.'}</Text>
    </>
  );

  if (needsName) {
    return (
      <Screen keyboard>
        <BackButton label="Cancel" onPress={dropPendingAction} />
        <H1 style={s.title}>What’s your name?</H1>
        <Sub>This is how friends and groups will see you.</Sub>
        {nameFields}
        <Button label="Done" loading={busy} onPress={saveName} disabled={!first.trim()} style={s.cta} />
      </Screen>
    );
  }

  const signup = mode === 'signup';
  return (
    <Screen keyboard>
      <BackButton label="Cancel" onPress={dropPendingAction} />
      <H1 style={s.title}>{signup ? 'Create your account' : 'Welcome back'}</H1>
      <Sub>{signup ? 'Join groups, start your own and add friends.' : 'Sign in with your email and password.'}</Sub>

      {signup && nameFields}
      <TextInput value={email} onChangeText={setEmail} inputMode="email" autoComplete="email" textContentType="emailAddress"
        autoCapitalize="none" autoCorrect={false} placeholder="Email" placeholderTextColor={color.mute}
        style={[s.input, signup ? s.gapBig : { marginTop: 18 }]} accessibilityLabel="Email" returnKeyType="next" />
      <View style={[s.input, s.gap, s.pwRow, pwFocus && s.focus]}>
        <TextInput value={password} onChangeText={setPassword} secureTextEntry={!show} autoCapitalize="none" autoCorrect={false}
          autoComplete={signup ? 'new-password' : 'current-password'} textContentType={signup ? 'newPassword' : 'password'}
          placeholder="Password" placeholderTextColor={color.mute} style={s.pw} accessibilityLabel="Password"
          onSubmitEditing={submit} returnKeyType="go" onFocus={() => setPwFocus(true)} onBlur={() => setPwFocus(false)} />
        <Pressable onPress={() => setShow((v) => !v)} accessibilityRole="button" accessibilityLabel={show ? 'Hide password' : 'Show password'} hitSlop={8}>
          <Text style={s.show}>{show ? 'Hide' : 'Show'}</Text>
        </Pressable>
      </View>
      {signup && (
        <Text style={[s.hint, password.length > 0 && password.length < MIN_PASSWORD && { color: color.acc }]}>
          At least {MIN_PASSWORD} characters.
        </Text>
      )}

      <Button label={signup ? 'Create account' : 'Sign in'} loading={busy} onPress={submit} disabled={!ready} style={s.cta} />
      <Button compact variant="ghost" style={s.switch}
        label={signup ? 'Already have an account? Sign in' : 'New to PlusOne? Create an account'}
        onPress={() => { setMode(signup ? 'signin' : 'signup'); setPassword(''); }} />

      <Note>Your email is never shown to anyone. Groups and friends see your first name and last initial.</Note>
      {backend.kind === 'mock' && <Note>Demo: any email and any password of 8+ characters work.</Note>}
    </Screen>
  );
}

const s = StyleSheet.create({
  title: { marginTop: 28 },
  input: {
    backgroundColor: color.field, borderWidth: 1, borderColor: color.line, borderRadius: 12, paddingHorizontal: 14,
    minHeight: 52, fontSize: 17, color: color.ink, fontFamily: font.regular,
  },
  gap: { marginTop: 10 },
  gapBig: { marginTop: 14 },
  pwRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  // The row draws the focus ring, so the field inside it doesn't draw its own on web.
  pw: { flex: 1, minHeight: 50, fontSize: 17, color: color.ink, fontFamily: font.regular, outlineStyle: 'none' } as any,
  focus: { borderColor: color.ink },
  show: { color: color.mute, fontFamily: font.semibold, fontSize: 14 },
  cta: { marginTop: 16 },
  switch: { marginTop: 8, alignSelf: 'center' },
  hint: { color: color.mute, fontFamily: font.regular, fontSize: 13, marginTop: 8 },
});
