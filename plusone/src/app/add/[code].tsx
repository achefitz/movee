import { StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Avatar } from '../../components/people';
import { Screen } from '../../components/Screen';
import { useToast } from '../../components/Toast';
import { BackButton, Button, ErrorView, H1, Loading, Note, Sub } from '../../components/ui';
import { friendlyError } from '../../data';
import { useAddFriendByLink, useFriendLink } from '../../data/hooks';
import { useSignedInAction } from '../../lib/authGate';
import { color, font } from '../../lib/theme';
import { displayName } from '../../lib/types';

/** Opened from someone's friend link: plusone://add/<code>. One tap (after sign-up if needed) and you're friends. */
export default function FriendLinkScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const preview = useFriendLink(code);
  const add = useAddFriendByLink();
  const signedIn = useSignedInAction();
  const toast = useToast();

  if (preview.isPending) return <Screen><BackButton /><Loading /></Screen>;
  const p = preview.data;
  if (!p) return <Screen><BackButton /><ErrorView message="This friend link doesn’t work anymore. Ask them to send it again." /></Screen>;

  const name = displayName(p.person);
  const onAdd = () => signedIn(() => add.mutate(code, {
    onSuccess: () => { toast(`You and ${p.person.firstName} are friends`); router.replace('/friends'); },
    onError: (e) => toast(friendlyError(e)),
  }));

  return (
    <Screen>
      <BackButton />
      <View style={s.center}>
        <Avatar person={p.person} size={88} />
        <H1 style={{ textAlign: 'center', marginTop: 14 }}>{p.state === 'self' ? 'This is your link' : name}</H1>
        <Sub style={{ textAlign: 'center' }}>
          {p.state === 'self' ? 'Send it to friends so they can add you.'
            : p.state === 'friends' ? `You and ${p.person.firstName} are friends.`
            : `${p.person.firstName} wants to see movies with you on PlusOne.`}
        </Sub>
      </View>
      {p.state === 'self' ? null : p.state === 'friends'
        ? <Text style={s.ok}>Friends ✓</Text>
        : <Button label={`Add ${p.person.firstName} as a friend`} loading={add.isPending} onPress={onAdd} style={{ marginTop: 22 }} />}
      {p.state === 'friends' && <Button variant="ghost" label="See your friends" onPress={() => router.replace('/friends')} style={{ marginTop: 12 }} />}
      <Note>Friends see each other’s private groups and can join them in one tap. You can remove a friend any time.</Note>
    </Screen>
  );
}

const s = StyleSheet.create({
  center: { alignItems: 'center', marginTop: 28, gap: 4 },
  ok: { color: color.ok, fontFamily: font.semibold, fontSize: 16, textAlign: 'center', marginTop: 22 },
});
