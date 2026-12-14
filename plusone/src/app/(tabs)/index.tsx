import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { PosterTile } from '../../components/art';
import { GroupCard } from '../../components/GroupCard';
import { Screen } from '../../components/Screen';
import { ErrorView, H1, H2, Loading, Note, Sub } from '../../components/ui';
import { backend } from '../../data';
import { usingTmdb } from '../../data/mockBackend';
import { useGroups, useMovies, useShowtimes, useTheaters } from '../../data/hooks';
import { shortTheaterName } from '../../lib/amc';
import { color, font, space } from '../../lib/theme';
import { useTheaterPref } from '../../lib/theaterPref';
import { nyDayKey } from '../../lib/time';

/** Home: pick your AMC (or all), then the films playing there, then tonight's open groups. */
export default function MoviesScreen() {
  const [theaterId, setTheaterId] = useTheaterPref();
  const theaters = useTheaters();
  const theater = theaters.data?.find((t) => t.id === theaterId) ?? null;
  const tonight = useGroups({ dayKey: nyDayKey(new Date()), excludeMine: true });
  const upcoming = useGroups({});
  const movies = useMovies();
  const times = useShowtimes({ theaterId: theater?.id }, !!theater);

  const atTheater = <T extends { showtime: { theaterId: string } }>(gs: T[] | undefined) =>
    (gs ?? []).filter((g) => !theater || g.showtime.theaterId === theater.id);
  const groupCount = (movieId: string) => atTheater(upcoming.data).filter((g) => g.showtime.movieId === movieId).length;
  // With a theater picked: only films it's showing (by its synced showtimes), in the usual order.
  const playing = theater && times.data ? new Set(times.data.map((t) => t.movieId)) : null;
  const shown = (movies.data ?? []).filter((m) => !playing || playing.has(m.id));
  const tonightHere = atTheater(tonight.data);
  const refreshing = tonight.isRefetching || movies.isRefetching || times.isRefetching;

  return (
    <Screen tabs refreshControl={
      <RefreshControl refreshing={refreshing} tintColor="#fff" onRefresh={() => { tonight.refetch(); upcoming.refetch(); movies.refetch(); if (theater) times.refetch(); }} />
    }>
      <H1>Who’s going tonight?</H1>
      <Sub>{theater ? `${theater.name} · ${theater.neighborhood.split(' · ')[0]}` : 'AMC theaters near you · New York'}</Sub>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.chips}
        contentContainerStyle={{ gap: 8, paddingHorizontal: space.page }} accessibilityLabel="Theater">
        {[{ id: null as string | null, label: 'All AMCs' }, ...(theaters.data ?? []).map((t) => ({ id: t.id as string | null, label: shortTheaterName(t.name) }))]
          .map((c) => {
            const on = c.id === (theater?.id ?? null);
            return (
              <Pressable key={c.id ?? 'all'} accessibilityRole="button" accessibilityState={{ selected: on }}
                onPress={() => setTheaterId(c.id)} style={[s.chip, on && s.chipOn]}>
                <Text style={[s.chipText, on && s.chipTextOn]}>{c.label}</Text>
              </Pressable>
            );
          })}
      </ScrollView>

      <H2>{theater ? 'Playing here' : 'Now playing'}</H2>
      {movies.isPending || (theater && times.isPending) ? <Loading />
        : movies.isError ? <ErrorView message="Couldn’t load movies." onRetry={() => movies.refetch()} />
        : theater && times.isError ? <ErrorView message="Couldn’t load this theater’s showtimes." onRetry={() => times.refetch()} />
        : !shown.length ? <Sub>No showtimes listed at {theater?.name ?? 'these theaters'} yet. Check back soon.</Sub>
        : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.row}
            contentContainerStyle={{ gap: 12, paddingHorizontal: space.page }} snapToInterval={130} decelerationRate="fast">
            {shown.map((m) => {
              const n = groupCount(m.id);
              return (
                <PosterTile key={m.id} movie={m} badge={n ? `${n} group${n > 1 ? 's' : ''}` : undefined}
                  onPress={() => router.push(`/movie/${m.id}`)} />
              );
            })}
          </ScrollView>
        )}

      <H2>Groups forming tonight</H2>
      {tonight.isPending ? <Loading />
        : tonight.isError ? <ErrorView message="Couldn’t load groups." onRetry={() => tonight.refetch()} />
        : tonightHere.length ? tonightHere.map((g) => <GroupCard key={g.id} group={g} showMovie />)
        : <Sub>No open groups left tonight{theater ? ' here' : ''}. Pick a film and a showtime to start one.</Sub>}

      <View>
        {backend.kind === 'mock' && (
          <Note>{usingTmdb
            ? 'Films now playing in US theaters, from TMDB. Showtimes and people are sample data. Theaters are real AMC NYC locations.'
            : 'Demo data: sample films and people. Theaters are real AMC NYC locations.'}</Note>
        )}
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  row: { marginHorizontal: -space.page, paddingBottom: 4 },
  chips: { marginHorizontal: -space.page, marginTop: 14, flexGrow: 0 },
  chip: { borderWidth: 1, borderColor: color.line, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14, minHeight: 38, justifyContent: 'center' },
  chipOn: { backgroundColor: color.ink, borderColor: color.ink },
  chipText: { color: color.ink, fontFamily: font.semibold, fontSize: 14 },
  chipTextOn: { color: '#111' },
});
