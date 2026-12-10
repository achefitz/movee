import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Hero } from '../../components/art';
import { Screen } from '../../components/Screen';
import { BackButton, ErrorView, Loading, Meta, Sub } from '../../components/ui';
import { useMovies, useShowtimes, useTheaters } from '../../data/hooks';
import { color, font, space } from '../../lib/theme';
import { nyDayKey, runtime, showTime, upcomingDays } from '../../lib/time';
import type { ShowtimeWithGroups } from '../../lib/types';

/** Movie detail: day picker, then each AMC theatre with its showtime chips, like the AMC app. */
export default function MovieScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const movie = useMovies().data?.find((m) => m.id === id);
  const theaters = useTheaters();
  const showtimes = useShowtimes(id);
  const days = useMemo(() => upcomingDays(5), []);
  const [day, setDay] = useState(days[0].key);

  const byTheater = useMemo(() => {
    const map = new Map<string, ShowtimeWithGroups[]>();
    for (const s of showtimes.data ?? []) {
      if (nyDayKey(s.startsAt) !== day) continue;
      map.set(s.theaterId, [...(map.get(s.theaterId) ?? []), s]);
    }
    return map;
  }, [showtimes.data, day]);

  if (!movie) return <Screen><BackButton /><Loading /></Screen>;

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
          return (
            <Pressable key={d.key} accessibilityRole="button" accessibilityState={{ selected: on }}
              accessibilityLabel={`${d.label}, ${d.date}`} onPress={() => setDay(d.key)} style={[s.day, on && s.dayOn]}>
              <Text style={[s.dayLabel, on && s.dayInk]}>{d.label}</Text>
              <Text style={[s.dayDate, on && s.dayInk]}>{d.date}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {showtimes.isPending || theaters.isPending ? <Loading />
        : showtimes.isError ? <ErrorView message="Couldn’t load showtimes." onRetry={() => showtimes.refetch()} />
        : (theaters.data ?? []).map((t) => {
          const list = byTheater.get(t.id) ?? [];
          return (
            <View key={t.id} style={s.th}>
              <Text style={s.thName}>{t.name}</Text>
              <Meta>{t.neighborhood}</Meta>
              {list.length ? (
                <View style={s.chips}>
                  {list.map((st) => <ShowtimeChip key={st.id} st={st} />)}
                </View>
              ) : <Sub style={{ marginTop: 8 }}>No more showtimes this day.</Sub>}
            </View>
          );
        })}
    </Screen>
  );
}

function ShowtimeChip({ st }: { st: ShowtimeWithGroups }) {
  const hot = st.groupCount > 0;
  const label = st.soldOut ? 'Sold out'
    : hot ? `${st.goingCount} going · ${st.groupCount} group${st.groupCount > 1 ? 's' : ''}`
    : 'Start a group';
  const time = showTime(st.startsAt) + (st.format !== 'Standard' ? ` ${st.format}` : '');
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${time}, ${label}`}
      onPress={() => router.push(`/showtime/${st.id}`)}
      style={({ pressed }) => [s.chip, hot && { borderColor: color.acc }, pressed && { opacity: 0.8 }]}>
      <Text style={s.chipTime}>{time}</Text>
      <Text style={[s.chipSub, hot && { color: color.acc }]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  heroMeta: { color: color.ink, fontFamily: font.medium, fontSize: 14, marginTop: 6 },
  day: { borderWidth: 1, borderColor: color.line, borderRadius: 10, paddingVertical: 6, paddingHorizontal: 12, minHeight: 44 },
  dayOn: { backgroundColor: color.ink, borderColor: color.ink },
  dayLabel: { color: color.ink, fontFamily: font.bold, fontSize: 13, lineHeight: 16 },
  dayDate: { color: color.ink, fontFamily: font.regular, fontSize: 13, lineHeight: 16 },
  dayInk: { color: '#111' },
  th: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: color.line },
  thName: { color: color.ink, fontFamily: font.bold, fontSize: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  chip: { borderWidth: 1, borderColor: color.line, backgroundColor: color.field, borderRadius: 10, paddingVertical: 6, paddingHorizontal: 12, minHeight: 44 },
  chipTime: { color: color.ink, fontFamily: font.bold, fontSize: 15 },
  chipSub: { color: color.mute, fontFamily: font.regular, fontSize: 11 },
});
