import { Platform, Share, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as ExpoLinking from 'expo-linking';
import { Screen } from '../../components/Screen';
import { useToast } from '../../components/Toast';
import { BackButton, Button, H1, Loading, Note, Sub } from '../../components/ui';
import { backend, friendlyError } from '../../data';
import { DEMO_FRIEND_LINK } from '../../data/mockBackend';
import { useMe, useMyFriendCode, useResetFriendCode } from '../../data/hooks';
import { confirmAction } from '../../lib/confirm';
import { color, font } from '../../lib/theme';
import { hasAccount } from '../../lib/types';

const friendLinkUrl = (code: string) => ExpoLinking.createURL(`/add/${code}`);

/**
 * Add friends with your personal link: text it to them, they open it and tap Add, and you're
 * friends. No contact upload, no phone numbers.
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
      <Sub>Send friends your link. When they open it and tap Add, you’re friends, and you’ll each see the other’s private groups.</Sub>

      <View style={s.card}>
        <Text style={s.label}>Your friend link</Text>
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

const s = StyleSheet.create({
  card: { backgroundColor: color.card, borderWidth: 1, borderColor: color.line, borderRadius: 14, padding: 16, marginTop: 18, gap: 6 },
  label: { color: color.mute, fontFamily: font.semibold, fontSize: 13 },
  url: { color: color.ink, fontFamily: font.semibold, fontSize: 16 },
  row: { flexDirection: 'row', gap: 8, justifyContent: 'center' },
  demo: { backgroundColor: color.tag, borderRadius: 12, padding: 12, marginTop: 14, gap: 6, alignItems: 'flex-start' },
  demoText: { color: color.tagInk, fontFamily: font.regular, fontSize: 13 },
});
