import { View } from 'react-native';
import { GroupCard } from '../../components/GroupCard';
import { Screen } from '../../components/Screen';
import { H1, H2, Loading, Sub } from '../../components/ui';
import { useMyGroups } from '../../data/hooks';

export default function MyGroupsScreen() {
  const q = useMyGroups();
  const joined = q.data?.filter((g) => g.myStatus === 'approved') ?? [];
  const requested = q.data?.filter((g) => g.myStatus === 'pending') ?? [];

  return (
    <Screen tabs>
      <H1>My groups</H1>
      <Sub>Upcoming showings you’ve joined or started</Sub>
      <View style={{ marginTop: 16 }}>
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
