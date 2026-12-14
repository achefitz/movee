import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Screen } from '../components/Screen';
import { useToast } from '../components/Toast';
import { BackButton, Button, H1, Loading, Note, Sub } from '../components/ui';
import { backend, friendlyError } from '../data';
import { qk, useMe } from '../data/hooks';
import { dropPendingAction, resumeAfterSignup } from '../lib/authGate';
import { color, font, noOutline } from '../lib/theme';
import { hasAccount, normalizeUsername, USERNAME_RE } from '../lib/types';

const CODE_LENGTH = 6;
const looksLikeEmail = (v: string) => /^\S+@\S+\.\S+$/.test(v.trim());

type Availability = 'idle' | 'checking' | 'free' | 'taken' | 'invalid';

/** Live "is this username free?" check, a moment after typing stops. */
function useUsernameCheck(raw: string): Availability {
  const [state, setState] = useState<Availability>('idle');
  const u = normalizeUsername(raw);
  useEffect(() => {
    if (!u) return setState('idle');
    if (!USERNAME_RE.test(u)) return setState('invalid');
    setState('checking');
    let live = true;
    const t = setTimeout(() => {
      backend.usernameAvailable(u).then((ok) => live && setState(ok ? 'free' : 'taken')).catch(() => live && setState('idle'));
    }, 350);
    return () => { live = false; clearTimeout(t); };
  }, [u]);
  return state;
}

/**
 * First choice: Continue with Google (then just pick a username, name prefilled from Google), or
 * email. Email sign-up is one form: name, username and email first, then confirm the email (the 6-digit code, or
 * the link in the same email) and you're in. The name and username travel with the sign-up and the
 * server applies them when the email is confirmed. Signing in is just email + code. Someone signed
 * in without a profile (rare: their username was taken meanwhile) gets the name/username form.
 * Whatever sent you here (Join, Start a group, a friend's link…) carries on once you're in.
 */
export default function SignupScreen() {
  const qc = useQueryClient();
  const toast = useToast();
  const me = useMe();

  const [mode, setMode] = useState<'signup' | 'signin'>('signup');
  const [withEmail, setWithEmail] = useState(false);
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const done = useRef(false);
  const avail = useUsernameCheck(username);

  const signedIn = !!me.data?.email;
  const step: 'start' | 'details' | 'code' | 'profile' = signedIn ? 'profile' : sentTo ? 'code' : withEmail ? 'details' : 'start';
  const fromGoogle = !!me.data?.suggestedName;

  // Coming back from Google with an error (Supabase puts it in the address): show it, then tidy the address.
  const [authError, setAuthError] = useState<string | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const params = new URLSearchParams(`${window.location.search.slice(1)}&${window.location.hash.slice(1)}`);
    const msg = params.get('error_description') || params.get('error');
    if (!msg) return;
    setAuthError(msg.replace(/\+/g, ' '));
    window.history.replaceState(null, '', window.location.pathname);
  }, []);

  // Signed in with Google: the name comes from there (editable); only the username is new.
  useEffect(() => {
    const n = me.data?.suggestedName;
    if (step !== 'profile' || !n) return;
    if (!first.trim()) setFirst(n.first);
    if (!last.trim()) setLast(n.last);
  }, [step, me.data?.suggestedName]); // eslint-disable-line react-hooks/exhaustive-deps

  const finish = (welcome: string) => {
    if (done.current) return;
    done.current = true;
    qc.invalidateQueries();
    if (router.canGoBack()) router.back(); else router.replace('/');
    toast(welcome);
    // Let the modal close before resuming the join / start-group that sent us here.
    setTimeout(resumeAfterSignup, 350);
  };

  // Confirmed (here, by the email link, or in another tab) with a full profile: straight in.
  useEffect(() => {
    if (hasAccount(me.data)) finish(mode === 'signin' ? `Welcome back, ${me.data!.firstName}` : `You’re in, ${me.data!.firstName}!`);
  }, [me.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) { toast(friendlyError(e)); } finally { setBusy(false); }
  };

  const detailsOk = mode === 'signin'
    ? looksLikeEmail(email)
    : !!first.trim() && avail === 'free' && looksLikeEmail(email);

  const sendCode = (to = email.trim().toLowerCase()) => {
    if (mode === 'signup') {
      if (!first.trim()) return toast('Enter your first name');
      if (avail === 'taken') return toast('That username is taken. Try another.');
      if (avail !== 'free') return toast('Pick a username');
    }
    if (!looksLikeEmail(to)) return toast('Enter your email');
    run(async () => {
      await backend.sendEmailCode(to, mode === 'signup',
        mode === 'signup' ? { first: first.trim(), last: last.trim(), username: normalizeUsername(username) } : undefined);
      setSentTo(to);
      setCode('');
    });
  };
  const google = () => run(async () => {
    await backend.signInWithGoogle();
    await qc.invalidateQueries({ queryKey: qk.me });
  });
  const confirm = (c: string) => run(async () => {
    await backend.confirmEmailCode(sentTo!, c);
    await qc.invalidateQueries({ queryKey: qk.me });
  });
  const onCode = (v: string) => {
    const c = v.replace(/\D/g, '').slice(0, CODE_LENGTH);
    setCode(c);
    if (c.length === CODE_LENGTH && !busy) confirm(c); // no button needed once the code is in
  };
  const saveProfile = () => {
    if (!first.trim()) return toast('Enter your first name');
    if (avail !== 'free') return toast(avail === 'taken' ? 'That username is taken. Try another.' : 'Pick a username');
    run(async () => {
      await backend.setProfile(first, last, normalizeUsername(username));
      await qc.invalidateQueries({ queryKey: qk.me });
    });
  };

  if (me.isPending) return <Screen><Loading /></Screen>;

  const nameFields = (
    <>
      <View style={s.nameRow}>
        <TextInput value={first} onChangeText={setFirst} autoComplete="given-name" textContentType="givenName"
          autoFocus placeholder="First name" placeholderTextColor={color.mute} style={[s.input, { flex: 1, minWidth: 0, width: 0 }]} maxLength={40}
          accessibilityLabel="First name" returnKeyType="next" />
        <TextInput value={last} onChangeText={setLast} autoComplete="family-name" textContentType="familyName"
          placeholder="Last name" placeholderTextColor={color.mute} style={[s.input, { flex: 1, minWidth: 0, width: 0 }]} maxLength={40}
          accessibilityLabel="Last name" returnKeyType="next" />
      </View>
      <Text style={s.hint}>Only your last initial is shown{first.trim() ? `: ${first.trim().split(' ')[0]}${last.trim() ? ` ${last.trim()[0].toUpperCase()}.` : ''}` : '.'}</Text>
      <View style={[s.input, s.userRow]}>
        <Text style={s.at}>@</Text>
        <TextInput value={username} onChangeText={(v) => setUsername(v.replace(/\s/g, '').replace(/^@/, '').toLowerCase())}
          autoCapitalize="none" autoCorrect={false} autoComplete="username" textContentType="username" maxLength={20}
          placeholder="username" placeholderTextColor={color.mute} style={s.userInput} accessibilityLabel="Username" returnKeyType="next" />
      </View>
      <Text style={[s.hint, (avail === 'taken' || avail === 'invalid') && { color: color.acc }, avail === 'free' && { color: color.ok }]}>
        {avail === 'free' ? `@${normalizeUsername(username)} is yours`
          : avail === 'taken' ? 'Taken. Try another.'
          : avail === 'invalid' ? '3–20 letters, numbers, _ or .'
          : avail === 'checking' ? 'Checking…'
          : 'Friends add you by this.'}
      </Text>
    </>
  );

  return (
    <Screen keyboard>
      <BackButton label="Cancel" onPress={dropPendingAction} />

      {step === 'start' && (
        <>
          <H1 style={s.title}>Join PlusOne</H1>
          <Sub>Find people to see movies with. Takes a few seconds.</Sub>
          {authError && <Text style={s.err} accessibilityRole="alert">Google sign-in didn’t work: {authError}</Text>}
          <Pressable accessibilityRole="button" accessibilityLabel="Continue with Google" onPress={google} disabled={busy}
            style={({ pressed }) => [s.google, (pressed || busy) && { opacity: 0.8 }]}>
            <Text style={s.gMark}>G</Text>
            <Text style={s.gText}>{busy ? 'Opening Google…' : 'Continue with Google'}</Text>
          </Pressable>
          <View style={s.or}><View style={s.orLine} /><Text style={s.orText}>or</Text><View style={s.orLine} /></View>
          <Button variant="ghost" label="Continue with email" onPress={() => setWithEmail(true)} />
          <Note>New or returning, same buttons. Your email is never shown to anyone.</Note>
        </>
      )}

      {step === 'details' && (
        <>
          <H1 style={s.title}>{mode === 'signup' ? 'Create your account' : 'Sign in'}</H1>
          <Sub>{mode === 'signup' ? 'One step, then confirm your email. No password.' : 'We’ll email you a code. No password needed.'}</Sub>
          {mode === 'signup' && <View style={{ marginTop: 18 }}>{nameFields}</View>}
          <TextInput value={email} onChangeText={setEmail} inputMode="email" autoComplete="email" textContentType="emailAddress"
            autoCapitalize="none" autoCorrect={false} autoFocus={mode === 'signin'} placeholder="you@example.com"
            placeholderTextColor={color.mute} style={[s.input, { marginTop: mode === 'signup' ? 14 : 18 }]} accessibilityLabel="Email"
            onSubmitEditing={() => sendCode()} returnKeyType="send" />
          <Button label={mode === 'signup' ? 'Create account' : 'Send code'} loading={busy} onPress={() => sendCode()}
            disabled={!detailsOk} style={s.cta} />
          <Pressable accessibilityRole="button" hitSlop={8} style={{ marginTop: 16, alignSelf: 'center' }}
            onPress={() => setMode(mode === 'signup' ? 'signin' : 'signup')}>
            <Text style={s.switch}>{mode === 'signup' ? 'Already have an account? ' : 'New here? '}
              <Text style={s.switchLink}>{mode === 'signup' ? 'Sign in' : 'Create an account'}</Text></Text>
          </Pressable>
          <Pressable accessibilityRole="button" hitSlop={8} style={{ marginTop: 12, alignSelf: 'center' }} onPress={() => setWithEmail(false)}>
            <Text style={s.switch}>Or <Text style={s.switchLink}>continue with Google</Text></Text>
          </Pressable>
        </>
      )}

      {step === 'code' && (
        <>
          <H1 style={s.title}>Confirm your email</H1>
          <Sub>We sent an email to {sentTo}. Enter its {CODE_LENGTH}-digit code here, or tap the link in it.
            It can take a minute; check spam too.</Sub>
          <TextInput value={code} onChangeText={onCode} inputMode="numeric" autoComplete="one-time-code"
            textContentType="oneTimeCode" autoFocus maxLength={CODE_LENGTH} placeholder="••••••" placeholderTextColor={color.mute}
            style={[s.input, s.code]} accessibilityLabel="Sign-in code" editable={!busy} />
          {busy && <Loading />}
          <View style={s.row}>
            <Button compact variant="ghost" label="Send again" onPress={() => sendCode(sentTo!)} />
            <Button compact variant="ghost" label="Change details" onPress={() => { setSentTo(null); setCode(''); }} />
          </View>
        </>
      )}

      {step === 'profile' && (
        <>
          <H1 style={s.title}>{fromGoogle ? 'Pick a username' : 'Finish your profile'}</H1>
          <Sub>{fromGoogle ? `Signed in as ${me.data?.email}. Check your name, then pick a username friends can add you by.`
            : 'Your name, and a username friends can add you by.'}</Sub>
          <View style={{ marginTop: 18 }}>{nameFields}</View>
          <Button label="Done" loading={busy} onPress={saveProfile} disabled={!first.trim() || avail !== 'free'} style={s.cta} />
        </>
      )}

      {backend.kind === 'mock' && step !== 'profile' && <Note>Demo: Google signs you in as Alex Chen; any email and any 6-digit code work.</Note>}
    </Screen>
  );
}

const s = StyleSheet.create({
  title: { marginTop: 28 },
  input: {
    backgroundColor: color.field, borderWidth: 1, borderColor: color.line, borderRadius: 12, paddingHorizontal: 14,
    minHeight: 52, fontSize: 17, color: color.ink, fontFamily: font.regular,
  },
  nameRow: { flexDirection: 'row', gap: 10 },
  userRow: { flexDirection: 'row', alignItems: 'center', marginTop: 14 },
  at: { color: color.mute, fontFamily: font.semibold, fontSize: 17, marginRight: 2 },
  userInput: { flex: 1, minHeight: 50, fontSize: 17, color: color.ink, fontFamily: font.semibold, ...noOutline },
  code: { marginTop: 18, fontSize: 28, letterSpacing: 10, textAlign: 'center', fontFamily: font.semibold },
  cta: { marginTop: 16 },
  row: { flexDirection: 'row', gap: 8, marginTop: 14, justifyContent: 'center' },
  hint: { color: color.mute, fontFamily: font.regular, fontSize: 13, marginTop: 8 },
  switch: { color: color.mute, fontFamily: font.regular, fontSize: 14 },
  google: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 24, minHeight: 52,
    borderRadius: 12, backgroundColor: '#fff',
  },
  gMark: { color: '#4285F4', fontFamily: font.bold, fontSize: 20 },
  gText: { color: '#1f1f1f', fontFamily: font.semibold, fontSize: 16 },
  or: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 14 },
  orLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: color.line },
  orText: { color: color.mute, fontFamily: font.regular, fontSize: 13 },
  err: { color: color.acc, fontFamily: font.semibold, fontSize: 14, marginTop: 14 },
  switchLink: { color: color.ink, fontFamily: font.semibold, textDecorationLine: 'underline' },
});
