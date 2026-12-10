import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Hero } from '../../components/art';
import { GroupCard } from '../../components/GroupCard';
import { Screen } from '../../components/Screen';
import { BackButton, Button, ErrorView, H2, Loading, Note, Sub } from '../../components/ui';
import { useGroups, useMovies } from '../../data/hooks';
import { useSignedInAction } from '../../lib/authGate';
import { color, font, space } from '../../lib/theme';
import { nyDayKey, runtime, upcomingDays } from '../../lib/time';

/**
 * Movie detail: pick a day, see who's going and when, or start a group with your own theater and time.
 * There's no showtime feed yet, so showtimes come from the people going (they check AMC).
 */
export default function MovieScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const movie = useMovies().data?.find((m) => m.id === id);
  const groups = useGroups({ movieId: id });
  const signedIn = useSignedInAction();
  const days = useMemo(() => upcomingDays(7), []);
  const [day, setDay] = useState(days[0].key);

  const counts = useMemo(() => {
    const c = new Map<string, number>();
    for (const g of groups.data ?? []) c.set(nyDayKey(g.showtime.startsAt), (c.get(nyDayKey(g.showtime.startsAt)) ?? 0) + 1);
    return c;
  }, [groups.data]);
  const today = (groups.data ?? []).filter((g) => nyDayKey(g.showtime.startsAt) === day);
  const dayName = days.find((d) => d.key === day)!;
  const label = dayName.label === 'Today' || dayName.label === 'Tomorrow' ? dayName.label.toLowerCase() : `on ${dayName.label}`;

  if (!movie) return <Screen><BackButton /><Loading /></Screen>;
  const start = () => signedIn(() => router.push({ pathname: '/group/new', params: { movieId: id, day } }));

  return (
    <Screen>
      <BackButton />
      <Hero movie={movie}>
        <Text style={s.heroMeta}>{[movie.rerelease && 'Back in theaters', movie.genre, movie.rating, runtime(movie.runtimeMin)].filter(Boolean).join(' · ')}</Text>
      </Hero>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space.page, marginTop: 14, marginBottom: 4 }}
        contentContainerStyle={{ gap: 8, paddingHorizontal: space.page }}>
        {days.map((d) => {
          const on = d.key === day;
          const n = counts.get(d.key) ?? 0;
          return (
            <Pressable key={d.key} accessibilityRole="button" accessibilityState={{ selected: on }}
              accessibilityLabel={`${d.label}, ${d.date}${n ? `, ${n} group${n > 1 ? 's' : ''}` : ''}`}
              onPress={() => setDay(d.key)} style={[s.day, on && s.dayOn]}>
              <Text style={[s.dayLabel, on && s.dayInk]}>{d.label}</Text>
              <Text style={[s.dayDate, on && s.dayInk]}>{d.date}</Text>
              {n > 0 && <Text style={[s.dayCount, on && s.dayInk]}>{n} group{n > 1 ? 's' : ''}</Text>}
            </Pressable>
          );
        })}
      </ScrollView>

      <H2>{today.length ? `Going ${label}` : `Nobody’s going ${label} yet`}</H2>
      {groups.isPending ? <Loading />
        : groups.isError ? <ErrorView message="Couldn’t load groups." onRetry={() => groups.refetch()} />
        : today.length ? today.map((g) => <GroupCard key={g.id} group={g} showTime />)
        : <Sub style={{ marginBottom: 12 }}>Going to see it? Start a group with your theater and time, and friends can join.</Sub>}

      <Button label={today.length ? 'Start your own group' : 'Start a group'} variant={today.length ? 'ghost' : 'primary'}
        style={{ marginTop: 8 }} onPress={start} />
      <Note>Showtimes come from the people going: whoever starts a group picks the AMC theater and time.</Note>
    </Screen>
  );
}

const s = StyleSheet.create({
  heroMeta: { color: color.ink, fontFamily: font.medium, fontSize: 14, marginTop: 6 },
  day: { borderWidth: 1, borderColor: color.line, borderRadius: 10, paddingVertical: 6, paddingHorizontal: 12, minHeight: 44 },
  dayOn: { backgroundColor: color.ink, borderColor: color.ink },
  dayLabel: { color: color.ink, fontFamily: font.bold, fontSize: 13, lineHeight: 16 },
  dayDate: { color: color.ink, fontFamily: font.regular, fontSize: 13, lineHeight: 16 },
  dayCount: { color: color.acc, fontFamily: font.semibold, fontSize: 11, lineHeight: 14 },
  dayInk: { color: '#111' },
});
