import { useMemo, useState } from 'react';
import { Linking, Platform, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import * as ExpoLinking from 'expo-linking';
import { Avatar } from '../../components/people';
import { Screen } from '../../components/Screen';
import { useToast } from '../../components/Toast';
import { BackButton, Button, H1, H2, Loading, Note, Sub } from '../../components/ui';
import { friendlyError } from '../../data';
import { useAddFriend, useMatchContacts, useRespondToFriend } from '../../data/hooks';
import { loadContacts } from '../../lib/contacts';
import { color, font } from '../../lib/theme';
import { displayName, type ContactMatch, type FriendState } from '../../lib/types';

const INVITE_LIMIT = 40;

/** Add friends from your phone's contacts: one tap for people already on PlusOne, a text invite for the rest. */
export default function AddFriendsScreen() {
  const toast = useToast();
  const match = useMatchContacts();
  const add = useAddFriend();
  const respond = useRespondToFriend();
  const [phase, setPhase] = useState<'intro' | 'loading' | 'denied' | 'unavailable' | 'ready'>('intro');
  const [sample, setSample] = useState(false);
  const [matches, setMatches] = useState<ContactMatch[]>([]);
  const [query, setQuery] = useState('');

  const find = async () => {
    setPhase('loading');
    try {
      const r = await loadContacts();
      if (r.status !== 'ok') return setPhase(r.status);
      setSample(r.sample);
      setMatches(await match.mutateAsync(r.contacts));
      setPhase('ready');
    } catch (e) {
      setPhase('intro');
      toast(friendlyError(e));
    }
  };

  const setState = (personId: string, state: FriendState) =>
    setMatches((ms) => ms.map((m) => (m.person?.id === personId ? { ...m, state } : m)));

  const q = query.trim().toLowerCase();
  const shown = useMemo(() => matches.filter((m) =>
    !q || m.contact.name.toLowerCase().includes(q) || (m.person && displayName(m.person).toLowerCase().includes(q))), [matches, q]);
  const onPlusOne = shown.filter((m) => m.person);
  const others = shown.filter((m) => !m.person);

  const invite = async (name: string, phone: string) => {
    const msg = `Want to see a movie together? I'm on PlusOne: ${ExpoLinking.createURL('/')}`;
    try {
      if (Platform.OS === 'web') await Share.share({ message: msg });
      else await Linking.openURL(`sms:${phone}${Platform.OS === 'ios' ? '&' : '?'}body=${encodeURIComponent(msg)}`);
    } catch {
      toast(`Couldn’t open messages. Send ${name.split(' ')[0]} this: ${msg}`);
    }
  };

  return (
    <Screen keyboard>
      <BackButton />
      <H1>Add friends</H1>
      <Sub>See who from your contacts is on PlusOne, and add them in one tap.</Sub>

      {phase === 'intro' && (
        <View style={s.card}>
          <Text style={s.cardTitle}>Find friends from your contacts</Text>
          <Sub>PlusOne checks which numbers belong to people on PlusOne. Your contacts aren’t uploaded or stored.</Sub>
          <Button label="Find friends" onPress={find} style={{ marginTop: 12, alignSelf: 'stretch' }} />
        </View>
      )}
      {phase === 'loading' && <Loading />}
      {phase === 'denied' && (
        <View style={s.card}>
          <Text style={s.cardTitle}>Contacts access is off</Text>
          <Sub>Turn on Contacts for PlusOne in Settings, then try again.</Sub>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <Button label="Open Settings" onPress={() => Linking.openSettings()} />
            <Button label="Try again" variant="ghost" onPress={find} />
          </View>
        </View>
      )}
      {phase === 'unavailable' && (
        <View style={s.card}>
          <Text style={s.cardTitle}>Open PlusOne on your phone</Text>
          <Sub>Finding friends from contacts works in the iPhone and Android apps.</Sub>
        </View>
      )}

      {phase === 'ready' && (
        <>
          {sample && <Text style={s.demo}>Demo: these are sample contacts. On a phone, PlusOne reads your real contacts.</Text>}
          <TextInput value={query} onChangeText={setQuery} placeholder="Search contacts" placeholderTextColor={color.mute}
            style={s.input} accessibilityLabel="Search contacts" autoCorrect={false} />

          <H2>On PlusOne · {onPlusOne.length}</H2>
          {onPlusOne.length === 0 && <Sub>{q ? 'No matches.' : 'None of your contacts are on PlusOne yet. Invite them below.'}</Sub>}
          {onPlusOne.map(({ contact, person, state }) => person && (
            <View key={contact.id} style={s.row}>
              <Avatar person={person} size={40} />
              <View style={s.mid}>
                <Text style={s.name}>{displayName(person)}</Text>
                <Text style={s.meta} numberOfLines={1}>{contact.name} in your contacts</Text>
              </View>
              {state === 'friends' ? <Text style={s.ok}>Friends ✓</Text>
                : state === 'outgoing' ? <Text style={s.metaR}>Requested</Text>
                : state === 'incoming' ? (
                  <Button compact label="Accept" onPress={() => respond.mutate({ userId: person.id, accept: true }, {
                    onSuccess: () => { setState(person.id, 'friends'); toast(`You and ${person.firstName} are friends`); },
                    onError: (e) => toast(friendlyError(e)),
                  })} />
                ) : (
                  <Button compact label="Add" accessibilityLabel={`Add ${displayName(person)}`}
                    onPress={() => add.mutate(person.id, {
                      onSuccess: (st) => {
                        setState(person.id, st);
                        toast(st === 'friends' ? `You and ${person.firstName} are friends` : `Request sent to ${person.firstName}`);
                      },
                      onError: (e) => toast(friendlyError(e)),
                    })} />
                )}
            </View>
          ))}

          <H2>Invite to PlusOne</H2>
          {others.slice(0, INVITE_LIMIT).map(({ contact }) => (
            <View key={contact.id} style={s.row}>
              <View style={s.mid}>
                <Text style={s.name} numberOfLines={1}>{contact.name}</Text>
                <Text style={s.meta}>{contact.phones[0]}</Text>
              </View>
              <Button compact variant="ghost" label="Invite" accessibilityLabel={`Invite ${contact.name}`}
                onPress={() => invite(contact.name, contact.phones[0])} />
            </View>
          ))}
          {others.length > INVITE_LIMIT && <Sub style={{ marginTop: 8 }}>Search to find more of your {others.length} contacts.</Sub>}
        </>
      )}

      <Note>Numbers are turned into a one-way code on your phone before PlusOne checks them, and only matches come back. Friends see your private groups; last names and phone numbers stay hidden.</Note>
    </Screen>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: color.card, borderWidth: 1, borderColor: color.line, borderRadius: 14, padding: 16, marginTop: 16, gap: 4 },
  cardTitle: { color: color.ink, fontFamily: font.bold, fontSize: 16 },
  demo: { color: color.tagInk, backgroundColor: color.tag, borderRadius: 10, padding: 10, fontFamily: font.regular, fontSize: 13, marginTop: 14, overflow: 'hidden' },
  input: {
    backgroundColor: color.field, borderWidth: 1, borderColor: color.line, borderRadius: 12, paddingHorizontal: 12,
    minHeight: 44, fontSize: 16, color: color.ink, fontFamily: font.regular, marginTop: 14,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: color.line },
  mid: { flex: 1, flexShrink: 1 },
  name: { color: color.ink, fontFamily: font.semibold, fontSize: 16 },
  meta: { color: color.mute, fontFamily: font.regular, fontSize: 13 },
  metaR: { color: color.mute, fontFamily: font.medium, fontSize: 13 },
  ok: { color: color.ok, fontFamily: font.semibold, fontSize: 13 },
});
