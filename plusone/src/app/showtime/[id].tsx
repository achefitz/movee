import { router, useLocalSearchParams } from 'expo-router';
import { GroupCard } from '../../components/GroupCard';
import { Screen } from '../../components/Screen';
import { BackButton, Button, ErrorView, H1, H2, Loading, Sub } from '../../components/ui';
import { useGroups, useMyGroups, useShowtime } from '../../data/hooks';
import { showDayKey, showTime, whenLabel } from '../../lib/time';
import { useSignedInAction } from '../../lib/authGate';

/** All public groups going to one showtime, and the way to start another. */
export default function ShowtimeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const st = useShowtime(id);
  const groups = useGroups({ showtimeId: id });
  const mine = useMyGroups().data?.find((g) => g.showtime.id === id);
  const signedIn = useSignedInAction();

  if (st.isPending) return <Screen><BackButton /><Loading /></Screen>;
  if (st.isError) return <Screen><BackButton /><ErrorView message="This showtime isn’t available." /></Screen>;

  const list = groups.data ?? [];
  const n = list.length;
  // Same film, theater and time, already filled in.
  const startGroup = () => signedIn(() => router.push({ pathname: '/group/new', params: {
    movieId: st.data.movieId, theaterId: st.data.theaterId, day: showDayKey(st.data.startsAt, st.data.theater.tz), time: showTime(st.data.startsAt, st.data.theater.tz),
  } }));

  return (
    <Screen>
      <BackButton />
      <H1>{st.data.movie.title}</H1>
      <Sub>{st.data.theater.name} · {whenLabel(st.data.startsAt, undefined, st.data.theater.tz)}{st.data.format !== 'Standard' ? ` · ${st.data.format}` : ''}</Sub>

      <H2>{groups.isPending ? 'Groups' : n ? `${n} group${n > 1 ? 's' : ''} going` : 'No groups yet'}</H2>
      {groups.isPending ? <Loading />
        : n ? list.map((g) => <GroupCard key={g.id} group={g} />)
        : <Sub style={{ marginBottom: 14 }}>Be the first. Start a group and others going to this showtime can join.</Sub>}

      {mine
        ? <Button label="Open your group" variant="ghost" style={{ marginTop: 6 }} onPress={() => router.push(`/group/${mine.id}`)} />
        : <Button label="Start a group for this showtime" variant={n ? 'ghost' : 'primary'} style={{ marginTop: 6 }} onPress={startGroup} />}
    </Screen>
  );
}
