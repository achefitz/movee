import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useToast } from './Toast';
import { Button } from './ui';
import { friendlyError } from '../data';
import { useJoinGroup } from '../data/hooks';
import { color, font } from '../lib/theme';
import { chainName } from '../lib/chains';
import { whenLabel } from '../lib/time';
import { approvedMembers, displayName, type FriendPlan } from '../lib/types';
import { useSignedInAction } from '../lib/authGate';

/** One plan under a friend's name (or, with `showFriend`, an invite on the Groups tab): film, time, theater, and a one-tap Join. */
export function PlanLine({ plan, indent = true, showFriend = false }: { plan: FriendPlan; indent?: boolean; showFriend?: boolean }) {
  const { group: g, invitedYou } = plan;
  const join = useJoinGroup();
  const signedIn = useSignedInAction();
  const toast = useToast();
  const going = approvedMembers(g).length;
  const full = going >= g.capacity;
  const askFirst = g.joinMode === 'approval' && !invitedYou;

  const onJoin = () => signedIn(() => join.mutate({ id: g.id }, {
    onSuccess: (st) => toast(st === 'approved' ? `You’re in with ${plan.friend.firstName}. Buy your ticket on ${chainName(g.showtime.theater.chain)} next.` : `Asked ${plan.friend.firstName} to join`),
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
      onPress={() => router.push(`/group/${g.id}`)} style={({ pressed }) => [s.plan, indent && { marginLeft: 50 }, pressed && { opacity: 0.85 }]}>
      <View style={s.mid}>
        {showFriend && <Text style={s.invited}>You’re invited · {displayName(plan.friend)} is going</Text>}
        <Text style={s.planTitle} numberOfLines={1}>🎬 {st.movie.title}</Text>
        <Text style={s.meta} numberOfLines={1}>{whenLabel(st.startsAt, undefined, st.theater.tz)} · {st.theater.name}</Text>
        <Text style={s.meta}>
          {going} of {g.capacity} going · {g.visibility === 'private' ? 'Private' : 'Public'}
          {invitedYou && !showFriend && g.myStatus !== 'approved' ? <Text style={s.invited}> · Invited you</Text> : null}
        </Text>
      </View>
      {right}
    </Pressable>
  );
}

const s = StyleSheet.create({
  mid: { flex: 1, flexShrink: 1 },
  meta: { color: color.mute, fontFamily: font.regular, fontSize: 13, lineHeight: 18 },
  metaR: { color: color.mute, fontFamily: font.medium, fontSize: 13 },
  in: { color: color.ok, fontFamily: font.semibold, fontSize: 13 },
  invited: { color: color.acc, fontFamily: font.semibold },
  plan: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: color.card, borderWidth: 1, borderColor: color.line, borderRadius: 12, padding: 10,
  },
  planTitle: { color: color.ink, fontFamily: font.semibold, fontSize: 14 },
});
