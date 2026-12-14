import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { More } from '../../components/icons';
import { Avatar } from '../../components/people';
import { Screen } from '../../components/Screen';
import { Sheet, SheetItem } from '../../components/Sheet';
import { useToast } from '../../components/Toast';
import { Button, H1, H2, Loading, Note, Sub } from '../../components/ui';
import { friendlyError } from '../../data';
import { useFriendPlans, useFriends, useJoinGroup, useRemoveFriend, useRespondToFriend } from '../../data/hooks';
import { color, font } from '../../lib/theme';
import { whenLabel } from '../../lib/time';
import { approvedMembers, displayName, type FriendPlan, type Person } from '../../lib/types';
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
        <H1>Friends</H1>
        <Button compact label="+ Add friends" onPress={addFriends} />
      </View>
      <Sub>Start a private group and it shows up here next to your name. Your friends can join in one tap.</Sub>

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

/** One plan under a friend's name: film, time, theater, and a one-tap Join. */
function PlanLine({ plan }: { plan: FriendPlan }) {
  const { group: g, invitedYou } = plan;
  const join = useJoinGroup();
  const signedIn = useSignedInAction();
  const toast = useToast();
  const going = approvedMembers(g).length;
  const full = going >= g.capacity;
  const askFirst = g.joinMode === 'approval' && !invitedYou;

  const onJoin = () => signedIn(() => join.mutate({ id: g.id }, {
    onSuccess: (st) => toast(st === 'approved' ? `You’re in with ${plan.friend.firstName}. Buy your ticket on AMC next.` : `Asked ${plan.friend.firstName} to join`),
    onError: (e) => toast(friendlyError(e)),
  }));

  let right;
  if (g.myStatus === 'approved') right = <Text style={s.in}>You’re in</Text>;
  else if (g.myStatus === 'pending') right = <Text style={s.metaR}>Requested</Text>;
  else if (full) right = <Text style={s.metaR}>Full</Text>;
  else right = <Button compact label={askFirst ? 'Ask to join' : 'Join'} loading={join.isPending} onPress={onJoin} />;

  const st = g.showtime;
  return (
    <Pressable accessibilityRole="button"
      accessibilityLabel={`${plan.friend.firstName}: ${st.movie.title}, ${whenLabel(st.startsAt, undefined, st.theater.tz)}, ${st.theater.name}`}
      onPress={() => router.push(`/group/${g.id}`)} style={({ pressed }) => [s.plan, pressed && { opacity: 0.85 }]}>
      <View style={s.mid}>
        <Text style={s.planTitle} numberOfLines={1}>🎬 {st.movie.title}</Text>
        <Text style={s.meta} numberOfLines={1}>{whenLabel(st.startsAt, undefined, st.theater.tz)} · {st.theater.name}</Text>
        <Text style={s.meta}>
          {going} of {g.capacity} going · {g.visibility === 'private' ? 'Private' : 'Public'}
          {invitedYou && g.myStatus !== 'approved' ? <Text style={s.invited}> · Invited you</Text> : null}
        </Text>
      </View>
      {right}
    </Pressable>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: color.line },
  row0: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  friend: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: color.line, gap: 8 },
  mid: { flex: 1, flexShrink: 1 },
  btns: { flexDirection: 'row', gap: 6 },
  name: { color: color.ink, fontFamily: font.semibold, fontSize: 16 },
  meta: { color: color.mute, fontFamily: font.regular, fontSize: 13, lineHeight: 18 },
  metaR: { color: color.mute, fontFamily: font.medium, fontSize: 13 },
  in: { color: color.ok, fontFamily: font.semibold, fontSize: 13 },
  invited: { color: color.acc, fontFamily: font.semibold },
  more: { width: 32, height: 40, alignItems: 'center', justifyContent: 'center' },
  plan: {
    flexDirection: 'row', alignItems: 'center', gap: 10, marginLeft: 50,
    backgroundColor: color.card, borderWidth: 1, borderColor: color.line, borderRadius: 12, padding: 10,
  },
  planTitle: { color: color.ink, fontFamily: font.semibold, fontSize: 14 },
  empty: { backgroundColor: color.card, borderWidth: 1, borderColor: color.line, borderRadius: 14, padding: 18, alignItems: 'center', gap: 4 },
  emptyTitle: { color: color.ink, fontFamily: font.bold, fontSize: 16 },
});
