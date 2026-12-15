import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { GroupCard } from '../../components/GroupCard';
import { Avatar } from '../../components/people';
import { PlanLine } from '../../components/PlanLine';
import { Screen } from '../../components/Screen';
import { useToast } from '../../components/Toast';
import { Button, H1, H2, Loading, Sub } from '../../components/ui';
import { friendlyError } from '../../data';
import { useFriendPlans, useMe, useMyGroups, useRespondToRequest } from '../../data/hooks';
import { color, font } from '../../lib/theme';
import { whenLabel } from '../../lib/time';
import { displayName, type Group, type Person } from '../../lib/types';

/** Your groups, plus what needs an answer: invites from friends and people asking to join groups you host. */
export default function MyGroupsScreen() {
  const q = useMyGroups();
  const me = useMe().data;
  const plans = useFriendPlans();
  const joined = q.data?.filter((g) => g.myStatus === 'approved') ?? [];
  const requested = q.data?.filter((g) => g.myStatus === 'pending') ?? [];
  const invites = (plans.data ?? []).filter((p) => p.invitedYou && !p.group.myStatus);
  const asks = joined
    .filter((g) => g.hostId === me?.id)
    .flatMap((g) => g.members.filter((m) => m.status === 'pending').map((m) => ({ group: g, person: m.person })));

  return (
    <Screen tabs>
      <H1>My groups</H1>
      <Sub>Upcoming showings you’ve joined or started</Sub>

      {invites.length > 0 && (
        <>
          <H2>Invites · {invites.length}</H2>
          <View style={{ gap: 8 }}>
            {invites.map((p) => <PlanLine key={p.group.id} plan={p} indent={false} showFriend />)}
          </View>
        </>
      )}

      {asks.length > 0 && (
        <>
          <H2>Requests to join · {asks.length}</H2>
          {asks.map((a) => <JoinRequest key={`${a.group.id}:${a.person.id}`} group={a.group} person={a.person} />)}
        </>
      )}

      {(invites.length > 0 || asks.length > 0) && <H2>Going</H2>}
      <View style={{ marginTop: invites.length || asks.length ? 0 : 16 }}>
        {q.isPending ? <Loading />
          : joined.length ? joined.map((g) => <GroupCard key={g.id} group={g} showMovie />)
          : <Sub style={{ textAlign: 'center', paddingVertical: 40 }}>No groups yet.{'\n'}Pick a showtime and join one.</Sub>}
      </View>
      {requested.length > 0 && (
        <>
          <H2>Requests sent</H2>
          {requested.map((g) => <GroupCard key={g.id} group={g} showMovie />)}
        </>
      )}
    </Screen>
  );
}

/** Someone asking to join a group you host: approve or decline right here. */
function JoinRequest({ group: g, person }: { group: Group; person: Person }) {
  const respond = useRespondToRequest();
  const toast = useToast();
  const st = g.showtime;
  const answer = (approve: boolean) => respond.mutate({ groupId: g.id, userId: person.id, approve }, {
    onSuccess: () => toast(approve ? `${person.firstName} is in` : 'Request declined'),
    onError: (e) => toast(friendlyError(e)),
  });
  return (
    <View style={s.row}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${displayName(person)} wants to join ${st.movie.title}`}
        onPress={() => router.push(`/group/${g.id}`)} style={s.who}>
        <Avatar person={person} size={40} />
        <View style={{ flex: 1, flexShrink: 1 }}>
          <Text style={s.name}>{displayName(person)}</Text>
          <Text style={s.meta} numberOfLines={1}>{st.movie.title} · {whenLabel(st.startsAt, undefined, st.theater.tz)}</Text>
        </View>
      </Pressable>
      <View style={s.btns}>
        <Button compact variant="ghost" label="Decline" disabled={respond.isPending} onPress={() => answer(false)} />
        <Button compact label="Approve" loading={respond.isPending} onPress={() => answer(true)} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: color.line },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  btns: { flexDirection: 'row', gap: 6 },
  name: { color: color.ink, fontFamily: font.semibold, fontSize: 16 },
  meta: { color: color.mute, fontFamily: font.regular, fontSize: 13, lineHeight: 18 },
});
