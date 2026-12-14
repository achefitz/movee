import { useEffect, useState } from 'react';
import { Platform, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import * as ExpoLinking from 'expo-linking';
import { PersonRow } from '../../components/people';
import { Screen } from '../../components/Screen';
import { useToast } from '../../components/Toast';
import { BackButton, Button, H1, Loading, Note, Sub } from '../../components/ui';
import { backend, friendlyError } from '../../data';
import { DEMO_FRIEND_LINK } from '../../data/mockBackend';
import { useAddFriend, useFindUser, useMe, useMyFriendCode, useResetFriendCode } from '../../data/hooks';
import { confirmAction } from '../../lib/confirm';
import { color, font, noOutline } from '../../lib/theme';
import { hasAccount, normalizeUsername, USERNAME_RE } from '../../lib/types';

const friendLinkUrl = (code: string) => ExpoLinking.createURL(`/add/${code}`);

/**
 * Add friends by username (they accept your request), or with your personal link: text it to
 * them, they open it and tap Add, and you're friends at once. No contact upload, no phone numbers.
 */
export default function AddFriendsScreen() {
  const toast = useToast();
  const me = useMe().data;
  const code = useMyFriendCode(hasAccount(me));
  const reset = useResetFriendCode();
  const url = code.data ? friendLinkUrl(code.data) : '';

  const copy = async () => {
    try {
      await (globalThis as any).navigator.clipboard.writeText(url);
      toast('Link copied');
    } catch {
      toast(url);
    }
  };
  const share = async () => {
    const message = `Let’s see a movie! Add me on PlusOne: ${url}`;
    if (Platform.OS === 'web' && !(globalThis as any).navigator?.share) return copy();
    try { await Share.share({ message }); } catch { copy(); }
  };
  const newLink = () => confirmAction({
    title: 'Make a new link?',
    message: 'Your current link stops working. Friends you already have stay friends.',
    confirm: 'New link',
    onConfirm: () => reset.mutate(undefined, {
      onSuccess: () => toast('New link ready'),
      onError: (e) => toast(friendlyError(e)),
    }),
  });

  return (
    <Screen>
      <BackButton />
      <H1>Add friends</H1>
      <Sub>Friends see each other’s private groups. Find them by username, or send them your link.</Sub>

      <FindByUsername />

      <View style={s.card}>
        <Text style={s.label}>Or send your friend link</Text>
        {code.isPending ? <Loading /> : code.isError ? <Sub>{friendlyError(code.error)}</Sub> : (
          <>
            <Text style={s.url} selectable numberOfLines={2} accessibilityLabel="Your friend link">{url}</Text>
            <Button label="Text your link" onPress={share} style={{ marginTop: 12, alignSelf: 'stretch' }} />
            <View style={s.row}>
              <Button compact variant="ghost" label="Copy link" onPress={copy} />
              <Button compact variant="ghost" label="New link" onPress={newLink} />
            </View>
          </>
        )}
      </View>

      {backend.kind === 'mock' && (
        <View style={s.demo}>
          <Text style={s.demoText}>Demo: see what a friend sees when they open a link.</Text>
          <Button compact variant="ghost" label="Open Lena’s link" onPress={() => router.push(`/add/${DEMO_FRIEND_LINK}`)} />
        </View>
      )}

      <Note>Anyone with your link can add you, so share it with people you know. Make a new link any time to retire the old one. Friends see your first name and last initial, never your email.</Note>
    </Screen>
  );
}

/** Type a username, see who it is, send a request. Exact match only, so nobody can browse users. */
function FindByUsername() {
  const toast = useToast();
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQuery(normalizeUsername(text)), 350);
    return () => clearTimeout(t);
  }, [text]);
  const found = useFindUser(query);
  const add = useAddFriend();
  const valid = USERNAME_RE.test(query);
  const r = found.data;

  const right = !r ? null
    : r.state === 'self' ? <Text style={s.state}>That’s you</Text>
    : r.state === 'friends' ? <Text style={s.state}>Friends</Text>
    : r.state === 'outgoing' ? <Text style={s.state}>Request sent</Text>
    : <Button compact label={r.state === 'incoming' ? 'Accept' : 'Add'} loading={add.isPending}
        onPress={() => add.mutate(r.person.id, {
          onSuccess: (st) => toast(st === 'friends' ? `You and ${r.person.firstName} are friends` : `Request sent to ${r.person.firstName}`),
          onError: (e) => toast(friendlyError(e)),
        })} />;

  return (
    <View style={s.card}>
      <Text style={s.label}>Add by username</Text>
      <View style={s.userRow}>
        <Text style={s.at}>@</Text>
        <TextInput value={text} onChangeText={(v) => setText(v.replace(/\s/g, '').replace(/^@/, '').toLowerCase())}
          autoCapitalize="none" autoCorrect={false} maxLength={20} placeholder="username" placeholderTextColor={color.mute}
          style={s.userInput} accessibilityLabel="Friend’s username" returnKeyType="search" />
      </View>
      {!valid ? null
        : found.isPending || query !== normalizeUsername(text) ? <Loading />
        : found.isError ? <Text style={s.hint}>{friendlyError(found.error)}</Text>
        : r ? <PersonRow person={r.person} right={right} />
        : <Text style={s.hint}>Nobody has @{query}. Check the spelling.</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  userRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: color.field, borderWidth: 1, borderColor: color.line, borderRadius: 12, paddingHorizontal: 12, minHeight: 48 },
  at: { color: color.mute, fontFamily: font.semibold, fontSize: 17, marginRight: 2 },
  userInput: { flex: 1, minHeight: 46, fontSize: 17, color: color.ink, fontFamily: font.semibold, ...noOutline },
  hint: { color: color.mute, fontFamily: font.regular, fontSize: 13, marginTop: 4 },
  state: { color: color.mute, fontFamily: font.semibold, fontSize: 13 },
  card: { backgroundColor: color.card, borderWidth: 1, borderColor: color.line, borderRadius: 14, padding: 16, marginTop: 18, gap: 6 },
  label: { color: color.mute, fontFamily: font.semibold, fontSize: 13 },
  url: { color: color.ink, fontFamily: font.semibold, fontSize: 16 },
  row: { flexDirection: 'row', gap: 8, justifyContent: 'center' },
  demo: { backgroundColor: color.tag, borderRadius: 12, padding: 12, marginTop: 14, gap: 6, alignItems: 'flex-start' },
  demoText: { color: color.tagInk, fontFamily: font.regular, fontSize: 13 },
});
