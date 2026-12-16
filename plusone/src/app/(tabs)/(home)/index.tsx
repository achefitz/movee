import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { PosterTile } from '../../../components/art';
import { GroupCard } from '../../../components/GroupCard';
import { MovieResults, MovieSearchBox, searchMovies } from '../../../components/MovieSearch';
import { Screen } from '../../../components/Screen';
import { TheaterPicker } from '../../../components/TheaterPicker';
import { ErrorView, H1, H2, Loading, Note, Sub } from '../../../components/ui';
import { backend } from '../../../data';
import { usingTmdb } from '../../../data/mockBackend';
import { useGroups, useMovies, useMyTheaters, useShowtimes } from '../../../data/hooks';
import { space } from '../../../lib/theme';
import { useTheaterPref } from '../../../lib/theaterPref';
import { showDayKey } from '../../../lib/time';

/** Home: your ZIP and the chains you want and the 10 nearest theaters (pick one, or all), the films playing there, then tonight's open groups. */
export default function MoviesScreen() {
  const [theaterId] = useTheaterPref();
  const nearby = useMyTheaters(); // starred + the 10 nearest
  const nearIds = (nearby.data ?? []).map((n) => n.theater.id);
  const theater = nearby.data?.find((n) => n.theater.id === theaterId)?.theater ?? null;
  const tonight = useGroups({ dayKey: showDayKey(new Date()), excludeMine: true });
  const upcoming = useGroups({});
  const movies = useMovies();
  // A theater picked for the first time gets its showtimes fetched now; poll for up to 3 minutes.
  const [query, setQuery] = useState('');
  const [fetching, setFetching] = useState<{ id: string; until: number } | null>(null);
  const poll = theater && fetching?.id === theater.id ? fetching.until : undefined;
  const times = useShowtimes(theater ? { theaterId: theater.id } : { theaterIds: nearIds }, !!nearIds.length, poll);
  const waiting = !!poll && Date.now() < poll && !times.data?.length;

  const here = new Set(theater ? [theater.id] : nearIds);
  const atTheater = <T extends { showtime: { theaterId: string } }>(gs: T[] | undefined) =>
    (gs ?? []).filter((g) => here.has(g.showtime.theaterId));
  const groupCount = (movieId: string) => atTheater(upcoming.data).filter((g) => g.showtime.movieId === movieId).length;
  // Films with showtimes at your theater (or any nearby one), in the usual order. If no theater
  // nearby has times yet (an area nobody has picked before), "all nearby" shows every film.
  const playing = new Set((times.data ?? []).map((t) => t.movieId));
  const filmsHere = (movies.data ?? []).filter((m) => playing.has(m.id) || (!theater && !playing.size));
  const tonightHere = atTheater(tonight.data);
  const results = query.trim() ? searchMovies(movies.data ?? [], query, playing) : null;
  const where = theater ? 'here' : 'near you';
  const refreshing = tonight.isRefetching || movies.isRefetching || times.isRefetching;

  return (
    <Screen tabs refreshControl={
      <RefreshControl refreshing={refreshing} tintColor="#fff" onRefresh={() => { tonight.refetch(); upcoming.refetch(); movies.refetch(); nearby.refetch(); times.refetch(); }} />
    }>
      <H1>Who’s going tonight?</H1>
      <Sub>Pick your theater to see what’s playing and who’s going.</Sub>

      <TheaterPicker onPicked={(id, started) => setFetching(started && id ? { id, until: Date.now() + 180_000 } : null)} />

      <MovieSearchBox value={query} onChange={setQuery} />

      {results ? (
        <>
          <H2>{results.length ? `${results.length} film${results.length > 1 ? 's' : ''}` : 'No matches'}</H2>
          {movies.isPending ? <Loading />
            : results.length ? <MovieResults movies={results} playing={playing} where={where} />
            : <Sub>No film in theaters matches “{query.trim()}”. Try part of the title.</Sub>}
        </>
      ) : (
        <>
          <H2>{theater ? 'Playing here' : 'Now playing nearby'}</H2>
          {movies.isPending || (nearIds.length && times.isPending) ? <Loading />
            : movies.isError ? <ErrorView message="Couldn’t load movies." onRetry={() => movies.refetch()} />
            : times.isError ? <ErrorView message="Couldn’t load showtimes." onRetry={() => times.refetch()} />
            : waiting ? <><Loading /><Sub style={{ textAlign: 'center' }}>Getting showtimes for {theater!.name}. This takes about a minute the first time.</Sub></>
            : !filmsHere.length ? <Sub>No showtimes listed at {theater?.name ?? 'these theaters'} yet. Check back soon.</Sub>
            : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.row}
                contentContainerStyle={{ gap: 12, paddingHorizontal: space.page }} snapToInterval={130} decelerationRate="fast">
                {filmsHere.map((m) => {
                  const n = groupCount(m.id);
                  return (
                    <PosterTile key={m.id} movie={m} badge={n ? `${n} group${n > 1 ? 's' : ''}` : undefined}
                      onPress={() => router.push(`/movie/${m.id}`)} />
                  );
                })}
              </ScrollView>
            )}
        </>
      )}

      <H2>Groups forming tonight</H2>
      {tonight.isPending ? <Loading />
        : tonight.isError ? <ErrorView message="Couldn’t load groups." onRetry={() => tonight.refetch()} />
        : tonightHere.length ? tonightHere.map((g) => <GroupCard key={g.id} group={g} showMovie />)
        : <Sub>No open groups left tonight{theater ? ' here' : ' near you'}. Pick a film and a showtime to start one.</Sub>}

      <View>
        {backend.kind === 'mock' && (
          <Note>{usingTmdb
            ? 'Films now playing in US theaters, from TMDB. Showtimes and people are sample data. Any ZIP shows these real Manhattan theaters.'
            : 'Demo data: sample films and people. Any ZIP shows these real Manhattan theaters.'}</Note>
        )}
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  row: { marginHorizontal: -space.page, paddingBottom: 4 },
});
