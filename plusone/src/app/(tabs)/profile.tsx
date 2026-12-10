import { router } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { PosterTile } from '../../components/art';
import { Avatar } from '../../components/people';
import { Screen } from '../../components/Screen';
import { Button, H1, H2, Meta, Note, Sub, Verified } from '../../components/ui';
import { useMe, useMovies, useMyGroups } from '../../data/hooks';
import { color, font, space } from '../../lib/theme';
import { displayName } from '../../lib/types';

const TIER = { insider: 'Insider', premiere: 'Premiere', a_list: 'A-List' } as const;

export default function ProfileScreen() {
  const me = useMe().data;
  const groups = useMyGroups().data ?? [];
  const movies = useMovies().data ?? [];
  const top = (me?.topMovieIds ?? []).map((id) => movies.find((m) => m.id === id)).filter((m) => !!m);
  const status = me?.verificationStatus ?? 'unverified';

  return (
    <Screen tabs>
      <H1>Your profile</H1>
      <View style={s.head}>
        {me
          ? <Avatar person={me} size={56} ring={color.bg} />
          : <View style={s.blank} />}
        <View>
          <Text style={s.name}>{me ? displayName(me) : 'Guest'}</Text>
          {status === 'verified' ? <Verified />
            : <Meta>{status === 'pending' ? 'Verification in review' : status === 'rejected' ? 'Verification didn’t go through' : 'Not verified yet'}</Meta>}
        </View>
      </View>

      <View style={s.stats}>
        <Stat value={String(groups.filter((g) => g.myStatus === 'approved').length)} label="Groups" />
        <Stat value="—" label="Show-up rate" />
        <Stat value={me?.stubsTier ? TIER[me.stubsTier] : '—'} label="AMC Stubs" />
      </View>

      {status !== 'verified' && status !== 'pending' && (
        <Button label="Get verified" style={{ marginTop: 16 }} onPress={() => router.push('/verify')} />
      )}

      {top.length > 0 && (
        <>
          <H2>Top 4 films</H2>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space.page }}
            contentContainerStyle={{ gap: 12, paddingHorizontal: space.page }}>
            {top.map((m) => <PosterTile key={m.id} movie={m} width={80} onPress={() => router.push(`/movie/${m.id}`)} />)}
          </ScrollView>
        </>
      )}

      <H2>Safety</H2>
      <Sub>Groups meet only inside the theater. Last names and phone numbers stay hidden. You can block, report or leave a group at any time from the group page.</Sub>
      <Note>Film data and posters from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.</Note>
    </Screen>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={s.stat}>
      <Text style={s.statValue}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', gap: 12, alignItems: 'center', marginTop: 12 },
  blank: { width: 56, height: 56, borderRadius: 28, backgroundColor: color.tag },
  name: { color: color.ink, fontFamily: font.bold, fontSize: 18 },
  stats: { flexDirection: 'row', gap: 8, marginTop: 14 },
  stat: { flex: 1, backgroundColor: color.card, borderWidth: 1, borderColor: color.line, borderRadius: 12, padding: 10, alignItems: 'center' },
  statValue: { color: color.ink, fontFamily: font.bold, fontSize: 20 },
  statLabel: { color: color.mute, fontFamily: font.regular, fontSize: 12 },
});
