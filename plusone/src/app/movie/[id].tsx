import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Hero } from '../../components/art';
import { GroupCard } from '../../components/GroupCard';
import { Screen } from '../../components/Screen';
import { Sheet, SheetItem } from '../../components/Sheet';
import { BackButton, Button, ErrorView, H2, Loading, Note, Sub } from '../../components/ui';
import { useGroups, useMovies, useMyGroups, useShowtimes, useTheaters } from '../../data/hooks';
import { openAmc, shortTheaterName } from '../../lib/amc';
import { useSignedInAction } from '../../lib/authGate';
import { color, font, space } from '../../lib/theme';
import { useTheaterPref } from '../../lib/theaterPref';
import { nyDayKey, runtime, showTime, upcomingDays } from '../../lib/time';
import { approvedMembers, displayName, type Showtime } from '../../lib/types';

/**
 * Movie detail: pick a day, see AMC's showtimes (at your theater, or all of them), tap a time to
 * see who's going and start a group or buy on AMC. Groups going that day are listed below.
 */
export default function MovieScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const movie = useMovies().data?.find((m) => m.id === id);
  const theaters = useTheaters();
  const times = useShowtimes({ movieId: id });
  const groups = useGroups({ movieId: id });
  const mine = useMyGroups().data;
  const signedIn = useSignedInAction();
  const [pref] = useTheaterPref();
  const [allTheaters, setAllTheaters] = useState(false);
  const [picked, setPicked] = useState<Showtime | null>(null);
  const days = useMemo(() => upcomingDays(7), []);
  const [day, setDay] = useState(days[0].key);

  const counts = useMemo(() => {
    const c = new Map<string, number>();
    for (const g of groups.data ?? []) c.set(nyDayKey(g.showtime.startsAt), (c.get(nyDayKey(g.showtime.startsAt)) ?? 0) + 1);
    return c;
  }, [groups.data]);
  const groupsOn = (groups.data ?? []).filter((g) => nyDayKey(g.showtime.startsAt) === day);
  const groupsAt = (showtimeId: string) => (groups.data ?? []).filter((g) => g.showtime.id === showtimeId);
  const dayName = days.find((d) => d.key === day)!;
  const label = dayName.label === 'Today' || dayName.label === 'Tomorrow' ? dayName.label.toLowerCase() : `on ${dayName.label}`;

  // Your theater first (or only, until you ask for all), then the rest A–Z.
  const pinned = theaters.data?.find((t) => t.id === pref) ?? null;
  const onDay = (times.data ?? []).filter((t) => nyDayKey(t.startsAt) === day);
  const byTheater = (theaters.data ?? [])
    .filter((t) => !pinned || allTheaters || t.id === pinned.id)
    .sort((a, b) => Number(b.id === pinned?.id) - Number(a.id === pinned?.id))
    .map((t) => ({ theater: t, times: onDay.filter((s) => s.theaterId === t.id) }))
    .filter((x) => x.times.length);
  const elsewhere = pinned && !allTheaters ? new Set(onDay.filter((s) => s.theaterId !== pinned.id).map((s) => s.theaterId)).size : 0;

  if (!movie) return <Screen><BackButton /><Loading /></Screen>;
  const pickedTheater = picked ? theaters.data?.find((t) => t.id === picked.theaterId) ?? null : null;
  const pickedGroups = picked ? groupsAt(picked.id) : [];
  const myGroup = picked ? mine?.find((g) => g.showtime.id === picked.id) : undefined;
  const startAt = (st: Showtime) => {
    setPicked(null);
    signedIn(() => router.push({ pathname: '/group/new', params: {
      movieId: id, theaterId: st.theaterId, day: nyDayKey(st.startsAt), time: showTime(st.startsAt),
    } }));
  };
  const startOwn = () => signedIn(() => router.push({ pathname: '/group/new', params: { movieId: id, day, ...(pinned ? { theaterId: pinned.id } : {}) } }));
  const openGroup = (groupId: string) => { setPicked(null); router.push(`/group/${groupId}`); };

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

      <H2>Showtimes {label}</H2>
      {times.isPending || theaters.isPending ? <Loading />
        : times.isError ? <ErrorView message="Couldn’t load showtimes." onRetry={() => times.refetch()} />
        : byTheater.length ? byTheater.map(({ theater, times: list }) => (
          <View key={theater.id} style={s.theater}>
            <Text style={s.thName}>{theater.name}</Text>
            <Text style={s.thSub}>{theater.neighborhood}</Text>
            <View style={s.times}>
              {list.map((st) => {
                const n = groupsAt(st.id).length;
                return (
                  <Pressable key={st.id} accessibilityRole="button"
                    accessibilityLabel={`${showTime(st.startsAt)}${st.format !== 'Standard' ? ` ${st.format}` : ''}${n ? `, ${n} group${n > 1 ? 's' : ''}` : ''}`}
                    onPress={() => setPicked(st)} style={[s.time, n > 0 && s.timeGroups]}>
                    <Text style={s.timeText}>{showTime(st.startsAt)}</Text>
                    {st.format !== 'Standard' && <Text style={s.timeFmt} numberOfLines={1}>{st.format}</Text>}
                    {n > 0 && <Text style={s.timeCount}>{n} group{n > 1 ? 's' : ''}</Text>}
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))
        : <Sub style={{ marginBottom: 8 }}>No AMC times listed {pinned && !allTheaters ? `at ${shortTheaterName(pinned.name)} ` : ''}{label}.</Sub>}
      {pinned && (
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setAllTheaters((v) => !v)}>
          <Text style={s.link}>{allTheaters ? `Only ${shortTheaterName(pinned.name)}` : `Show all theaters${elsewhere ? ` (${elsewhere} more)` : ''}`}</Text>
        </Pressable>
      )}

      <H2>{groupsOn.length ? `Going ${label}` : `Nobody’s going ${label} yet`}</H2>
      {groups.isPending ? <Loading />
        : groups.isError ? <ErrorView message="Couldn’t load groups." onRetry={() => groups.refetch()} />
        : groupsOn.length ? groupsOn.map((g) => <GroupCard key={g.id} group={g} showTime />)
        : <Sub style={{ marginBottom: 12 }}>Tap a showtime above to start a group, and friends can join.</Sub>}

      <Button label="Time not listed? Start a group" variant="ghost" style={{ marginTop: 8 }} onPress={startOwn} />
      <Note>Showtimes from AMC, updated every other day. Tickets are bought on AMC.</Note>

      <Sheet visible={!!picked} onClose={() => setPicked(null)}
        title={picked ? `${showTime(picked.startsAt)} · ${pickedTheater ? shortTheaterName(pickedTheater.name) : ''}${picked.format !== 'Standard' ? ` · ${picked.format}` : ''}` : ''}>
        {pickedGroups.map((g) => {
          const host = g.members.find((m) => m.person.id === g.hostId)?.person;
          return <SheetItem key={g.id} label={`${host ? `${displayName(host)}’s group` : 'Group'} · ${approvedMembers(g).length} of ${g.capacity}`}
            hint={g.id === myGroup?.id ? 'You’re in this one' : g.joinMode === 'approval' ? 'Host approves each person' : 'Open to join'}
            onPress={() => openGroup(g.id)} />;
        })}
        {picked && (myGroup
          ? !pickedGroups.some((g) => g.id === myGroup.id) && <SheetItem label="Open your group" onPress={() => openGroup(myGroup.id)} />
          : <SheetItem label={`Start a group at ${showTime(picked.startsAt)}`} hint="Pick size and who can join next" onPress={() => startAt(picked)} />)}
        {picked && <SheetItem label="Buy tickets on AMC ↗" hint="Opens the AMC app if you have it" onPress={() => { setPicked(null); openAmc(pickedTheater); }} />}
      </Sheet>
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
  theater: { marginBottom: 16 },
  thName: { color: color.ink, fontFamily: font.semibold, fontSize: 15 },
  thSub: { color: color.mute, fontFamily: font.regular, fontSize: 13, marginBottom: 8 },
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  time: {
    minWidth: 76, alignItems: 'center', borderWidth: 1, borderColor: color.line, borderRadius: 10,
    paddingVertical: 8, paddingHorizontal: 10, backgroundColor: color.field,
  },
  timeGroups: { borderColor: color.acc },
  timeText: { color: color.ink, fontFamily: font.semibold, fontSize: 15 },
  timeFmt: { color: color.mute, fontFamily: font.regular, fontSize: 11, marginTop: 1, maxWidth: 110 },
  timeCount: { color: color.acc, fontFamily: font.semibold, fontSize: 11, marginTop: 1 },
  link: { color: color.ink, fontFamily: font.semibold, fontSize: 14, marginBottom: 4, textDecorationLine: 'underline' },
});
