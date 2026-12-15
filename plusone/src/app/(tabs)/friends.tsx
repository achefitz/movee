import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { AddPerson, More } from '../../components/icons';
import { Avatar } from '../../components/people';
import { Screen } from '../../components/Screen';
import { Sheet, SheetItem } from '../../components/Sheet';
import { useToast } from '../../components/Toast';
import { Button, H2, Loading, Note, Sub } from '../../components/ui';
import { friendlyError } from '../../data';
import { useFriendPlans, useFriends, useRemoveFriend, useRespondToFriend } from '../../data/hooks';
import { PlanLine } from '../../components/PlanLine';
import { color, font } from '../../lib/theme';
import { displayName, type Person } from '../../lib/types';
import { useSignedInAction } from '../../lib/authGate';

/**
 * Your friends, each with what they're going to see. A friend's private group shows up here,
 * next to their name, and you can join it in one tap.
 */
export default function FriendsScreen() {
  const friends = useFriends();
  const plans = useFriendPlans();
  const respond = useRespondToFriend();
  const remove = useRemoveFriend();
  const toast = useToast();
  const [target, setTarget] = useState<Person | null>(null);
  const gate = useSignedInAction();
  const addFriends = () => gate(() => router.push('/friends/add'));

  const all = friends.data ?? [];
  const incoming = all.filter((f) => f.state === 'incoming');
  const accepted = all.filter((f) => f.state === 'friends');
  const outgoing = all.filter((f) => f.state === 'outgoing');
  const plansFor = (id: string) => (plans.data ?? []).filter((p) => p.friend.id === id);
  // Friends with plans first, soonest plan first; then everyone else by name.
  const firstPlan = (id: string) => plansFor(id)[0]?.group.showtime.startsAt ?? '9999';
  const sorted = [...accepted].sort((a, b) =>
    firstPlan(a.person.id).localeCompare(firstPlan(b.person.id)) || a.person.firstName.localeCompare(b.person.firstName));

  return (
    <Screen tabs>
      <View style={s.head}>
        <View style={s.side} />
        <Text style={s.title} accessibilityRole="header">Friends</Text>
        <View style={[s.side, { alignItems: 'flex-end' }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Add friends" hitSlop={10} onPress={addFriends}
            style={({ pressed }) => [s.icon, pressed && { opacity: 0.6 }]}>
            <AddPerson />
          </Pressable>
        </View>
      </View>
      <Sub style={{ marginTop: 4 }}>Start a private group and it shows up here next to your name. Your friends can join in one tap.</Sub>

      {friends.isPending ? <Loading /> : (
        <>
          {incoming.length > 0 && (
            <>
              <H2>Friend requests · {incoming.length}</H2>
              {incoming.map(({ person }) => (
                <View key={person.id} style={s.row}>
                  <Avatar person={person} size={40} />
                  <View style={s.mid}>
                    <Text style={s.name}>{displayName(person)}</Text>
                    <Text style={s.meta}>Wants to be friends</Text>
                  </View>
                  <View style={s.btns}>
                    <Button compact variant="ghost" label="Decline"
                      onPress={() => respond.mutate({ userId: person.id, accept: false })} />
                    <Button compact label="Accept"
                      onPress={() => respond.mutate({ userId: person.id, accept: true }, {
                        onSuccess: () => toast(`You and ${person.firstName} are friends`),
                        onError: (e) => toast(friendlyError(e)),
                      })} />
                  </View>
                </View>
              ))}
            </>
          )}

          <H2>Your friends{accepted.length ? ` · ${accepted.length}` : ''}</H2>
          {accepted.length === 0 && (
            <View style={s.empty}>
              <Text style={s.emptyTitle}>See movies with people you know</Text>
              <Sub style={{ textAlign: 'center' }}>Text friends your link to add them. When they start a private group, you’ll see it here.</Sub>
              <Button label="Add friends" onPress={addFriends} style={{ marginTop: 12, alignSelf: 'stretch' }} />
            </View>
          )}
          {sorted.map(({ person }) => (
            <View key={person.id} style={s.friend}>
              <View style={s.row0}>
                <Avatar person={person} size={40} />
                <View style={s.mid}>
                  <Text style={s.name}>{displayName(person)}</Text>
                  {plansFor(person.id).length === 0 && <Text style={s.meta}>No plans yet</Text>}
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel={`Options for ${displayName(person)}`} hitSlop={10}
                  onPress={() => setTarget(person)} style={s.more}>
                  <More />
                </Pressable>
              </View>
              {plansFor(person.id).map((p) => <PlanLine key={p.group.id} plan={p} />)}
            </View>
          ))}

          {outgoing.length > 0 && (
            <>
              <H2>Requests sent</H2>
              {outgoing.map(({ person }) => (
                <View key={person.id} style={s.row}>
                  <Avatar person={person} size={40} />
                  <View style={s.mid}>
                    <Text style={s.name}>{displayName(person)}</Text>
                    <Text style={s.meta}>Waiting for them to accept</Text>
                  </View>
                  <Button compact variant="ghost" label="Cancel" onPress={() => remove.mutate(person.id)} />
                </View>
              ))}
            </>
          )}
        </>
      )}

      <Note>Friends see your private groups. Last names and emails stay hidden.</Note>

      <Sheet visible={!!target} onClose={() => setTarget(null)} title={target ? displayName(target) : ''}>
        <SheetItem label="Message" hint="Opens your chat in Chats" onPress={() => {
          const p = target;
          setTarget(null);
          if (p) router.push(`/chat/dm/${p.id}`);
        }} />
        <SheetItem label="Remove friend" danger hint="They won’t see your private groups anymore. They aren’t told."
          onPress={() => {
            const p = target;
            setTarget(null);
            if (p) remove.mutate(p.id, { onSuccess: () => toast(`Removed ${p.firstName}`) });
          }} />
      </Sheet>
    </Screen>
  );
}

const s = StyleSheet.create({
  // Same header as Chats: small centered title, action icon on the right.
  head: { flexDirection: 'row', alignItems: 'center', minHeight: 44, marginTop: 4 },
  side: { width: 44 },
  title: { flex: 1, textAlign: 'center', color: color.ink, fontFamily: font.bold, fontSize: 17 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: color.line },
  row0: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  friend: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: color.line, gap: 8 },
  mid: { flex: 1, flexShrink: 1 },
  btns: { flexDirection: 'row', gap: 6 },
  name: { color: color.ink, fontFamily: font.semibold, fontSize: 16 },
  meta: { color: color.mute, fontFamily: font.regular, fontSize: 13, lineHeight: 18 },
  icon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  more: { width: 32, height: 40, alignItems: 'center', justifyContent: 'center' },
  empty: { backgroundColor: color.card, borderWidth: 1, borderColor: color.line, borderRadius: 14, padding: 18, alignItems: 'center', gap: 4 },
  emptyTitle: { color: color.ink, fontFamily: font.bold, fontSize: 16 },
});
