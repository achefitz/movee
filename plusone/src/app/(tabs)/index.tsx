import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { PosterTile } from '../../components/art';
import { GroupCard } from '../../components/GroupCard';
import { Screen } from '../../components/Screen';
import { ErrorView, H1, H2, Loading, Note, Sub } from '../../components/ui';
import { backend } from '../../data';
import { usingTmdb } from '../../data/mockBackend';
import { useGroups, useMovies } from '../../data/hooks';
import { space } from '../../lib/theme';
import { nyDayKey } from '../../lib/time';

/** Home: "Who's going tonight?" with tonight's open groups, then Now playing. */
export default function MoviesScreen() {
  const tonight = useGroups({ dayKey: nyDayKey(new Date()), excludeMine: true });
  const upcoming = useGroups({});
  const movies = useMovies();

  const groupCount = (movieId: string) => upcoming.data?.filter((g) => g.showtime.movieId === movieId).length ?? 0;
  const refreshing = tonight.isRefetching || movies.isRefetching;

  return (
    <Screen tabs refreshControl={
      <RefreshControl refreshing={refreshing} tintColor="#fff" onRefresh={() => { tonight.refetch(); upcoming.refetch(); movies.refetch(); }} />
    }>
      <H1>Who’s going tonight?</H1>
      <Sub>AMC theaters near you · New York</Sub>

      <H2>Groups forming tonight</H2>
      {tonight.isPending ? <Loading />
        : tonight.isError ? <ErrorView message="Couldn’t load groups." onRetry={() => tonight.refetch()} />
        : tonight.data.length ? tonight.data.map((g) => <GroupCard key={g.id} group={g} showMovie />)
        : <Sub>No open groups left tonight. Start one from any showtime.</Sub>}

      <H2>Now playing</H2>
      {movies.isPending ? <Loading />
        : movies.isError ? <ErrorView message="Couldn’t load movies." onRetry={() => movies.refetch()} />
        : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.row}
            contentContainerStyle={{ gap: 12, paddingHorizontal: space.page }} snapToInterval={130} decelerationRate="fast">
            {movies.data.map((m) => {
              const n = groupCount(m.id);
              return (
                <PosterTile key={m.id} movie={m} badge={n ? `${n} group${n > 1 ? 's' : ''}` : undefined}
                  onPress={() => router.push(`/movie/${m.id}`)} />
              );
            })}
          </ScrollView>
        )}

      <View>
        {backend.kind === 'mock' && (
          <Note>{usingTmdb
            ? 'Films now playing in US theaters, from TMDB. Showtimes and people are sample data. Theaters are real AMC NYC locations.'
            : 'Demo data: sample films and people. Theaters are real AMC NYC locations.'}</Note>
        )}
        <Note style={{ marginTop: 6 }}>Film data and posters from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.</Note>
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({ row: { marginHorizontal: -space.page, paddingBottom: 4 } });
