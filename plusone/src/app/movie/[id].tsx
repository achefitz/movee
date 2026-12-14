import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Hero } from '../../components/art';
import { GroupCard } from '../../components/GroupCard';
import { Screen } from '../../components/Screen';
import { Sheet, SheetItem } from '../../components/Sheet';
import { BackButton, Button, ErrorView, H2, Loading, Note, Sub } from '../../components/ui';
import { useGroups, useMovies, useMyGroups, useNearbyTheaters, useShowtimes } from '../../data/hooks';
import { openAmc, shortTheaterName } from '../../lib/amc';
import { useSignedInAction } from '../../lib/authGate';
import { color, font, space } from '../../lib/theme';
import { formatSections } from '../../lib/formats';
import { useTheaterPref } from '../../lib/theaterPref';
import { dayKey, runtime, showTime, upcomingDays, zoneSuffix } from '../../lib/time';
import { approvedMembers, displayName, type Showtime } from '../../lib/types';

/**
 * Movie detail: pick a day, see AMC's showtimes at your theater (or all 10 near you), split by
 * format with premium screens first, like the AMC app. Tap a time to see who's going and start a
 * group or buy on AMC. Groups going that day at theaters near you are listed below.
 */
export default function MovieScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const movie = useMovies().data?.find((m) => m.id === id);
  const nearby = useNearbyTheaters();
  const near = (nearby.data ?? []).map((n) => n.theater);
  const tzOf = (theaterId: string) => near.find((t) => t.id === theaterId)?.tz;
  const times = useShowtimes({ movieId: id, theaterIds: near.map((t) => t.id) }, !!near.length);
  const allGroups = useGroups({ movieId: id });
  const nearIds = new Set(near.map((t) => t.id));
  const groups = { ...allGroups, data: allGroups.data?.filter((g) => nearIds.has(g.showtime.theaterId)) };
  const mine = useMyGroups().data;
  const signedIn = useSignedInAction();
  const [pref] = useTheaterPref();
  const [allTheaters, setAllTheaters] = useState(false);
  const [picked, setPicked] = useState<Showtime | null>(null);
  const days = useMemo(() => upcomingDays(7), [near[0]?.tz]); // eslint-disable-line react-hooks/exhaustive-deps
  const [day, setDay] = useState(days[0].key);

  const counts = useMemo(() => {
    const c = new Map<string, number>();
    for (const g of groups.data ?? []) {
      const k = dayKey(g.showtime.startsAt, g.showtime.theater.tz);
      c.set(k, (c.get(k) ?? 0) + 1);
    }
    return c;
  }, [groups.data]);
  const groupsOn = (groups.data ?? []).filter((g) => dayKey(g.showtime.startsAt, g.showtime.theater.tz) === day);
  const groupsAt = (showtimeId: string) => (groups.data ?? []).filter((g) => g.showtime.id === showtimeId);
  const dayName = days.find((d) => d.key === day) ?? days[0];
  const label = dayName.label === 'Today' || dayName.label === 'Tomorrow' ? dayName.label.toLowerCase() : `on ${dayName.label}`;

  // Your theater first (or only, until you ask for all), then the rest A–Z.
  const pinned = near.find((t) => t.id === pref) ?? null;
  const onDay = (times.data ?? []).filter((t) => dayKey(t.startsAt, tzOf(t.theaterId)) === day);
  const byTheater = near
    .filter((t) => !pinned || allTheaters || t.id === pinned.id)
    .sort((a, b) => Number(b.id === pinned?.id) - Number(a.id === pinned?.id))
    .map((t) => ({ theater: t, times: onDay.filter((s) => s.theaterId === t.id) }))
    .filter((x) => x.times.length);
  const elsewhere = pinned && !allTheaters ? new Set(onDay.filter((s) => s.theaterId !== pinned.id).map((s) => s.theaterId)).size : 0;

  if (!movie) return <Screen><BackButton /><Loading /></Screen>;
  const pickedTheater = picked ? near.find((t) => t.id === picked.theaterId) ?? null : null;
  const pickedTz = pickedTheater?.tz;
  const pickedGroups = picked ? groupsAt(picked.id) : [];
  const myGroup = picked ? mine?.find((g) => g.showtime.id === picked.id) : undefined;
  const startAt = (st: Showtime) => {
    setPicked(null);
    signedIn(() => router.push({ pathname: '/group/new', params: {
      movieId: id, theaterId: st.theaterId, day: dayKey(st.startsAt, tzOf(st.theaterId)), time: showTime(st.startsAt, tzOf(st.theaterId)),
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
      {nearby.isPending || (near.length && times.isPending) ? <Loading />
        : times.isError ? <ErrorView message="Couldn’t load showtimes." onRetry={() => times.refetch()} />
        : byTheater.length ? byTheater.map(({ theater, times: list }) => (
          <View key={theater.id} style={s.theater}>
            <Text style={s.thName}>{theater.name}</Text>
            <Text style={s.thSub}>{theater.neighborhood}{zoneSuffix(list[0].startsAt, theater.tz) && ` · times in${zoneSuffix(list[0].startsAt, theater.tz)}`}</Text>
            {formatSections(list).map((sec) => (
              <View key={sec.format} style={s.fmt}>
                <View style={s.fmtHead}>
                  <Text style={[s.fmtName, sec.premium && s.fmtPremium]}>{sec.format}</Text>
                  {sec.blurb && <Text style={s.fmtBlurb} numberOfLines={1}>{sec.blurb}</Text>}
                </View>
                <View style={s.times}>
                  {sec.times.map((st) => {
                    const n = groupsAt(st.id).length;
                    const at = showTime(st.startsAt, theater.tz);
                    return (
                      <Pressable key={st.id} accessibilityRole="button"
                        accessibilityLabel={`${at}${zoneSuffix(st.startsAt, theater.tz)} ${sec.format}${n ? `, ${n} group${n > 1 ? 's' : ''}` : ''}`}
                        onPress={() => setPicked(st)} style={[s.time, n > 0 && s.timeGroups]}>
                        <Text style={s.timeText}>{at}</Text>
                        {n > 0 && <Text style={s.timeCount}>{n} group{n > 1 ? 's' : ''}</Text>}
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
          </View>
        ))
        : <Sub style={{ marginBottom: 8 }}>No AMC times listed {pinned && !allTheaters ? `at ${shortTheaterName(pinned.name)} ` : ''}{label}.</Sub>}
      {pinned && (
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setAllTheaters((v) => !v)}>
          <Text style={s.link}>{allTheaters ? `Only ${shortTheaterName(pinned.name)}` : `Show all nearby theaters${elsewhere ? ` (${elsewhere} more)` : ''}`}</Text>
        </Pressable>
      )}

      <H2>{groupsOn.length ? `Going ${label}` : `Nobody’s going ${label} yet`}</H2>
      {groups.isPending ? <Loading />
        : groups.isError ? <ErrorView message="Couldn’t load groups." onRetry={() => groups.refetch()} />
        : groupsOn.length ? groupsOn.map((g) => <GroupCard key={g.id} group={g} showTime />)
        : <Sub style={{ marginBottom: 12 }}>Tap a showtime above to start a group, and friends can join.</Sub>}

      <Button label="Time not listed? Start a group" variant="ghost" style={{ marginTop: 8 }} onPress={startOwn} />
      <Note>Showtimes from AMC via Google, refreshed every day or two. Tickets are bought on AMC.</Note>

      <Sheet visible={!!picked} onClose={() => setPicked(null)}
        title={picked ? `${showTime(picked.startsAt, pickedTz)}${zoneSuffix(picked.startsAt, pickedTz)} · ${pickedTheater ? shortTheaterName(pickedTheater.name) : ''}${picked.format !== 'Standard' ? ` · ${picked.format}` : ''}` : ''}>
        {pickedGroups.map((g) => {
          const host = g.members.find((m) => m.person.id === g.hostId)?.person;
          return <SheetItem key={g.id} label={`${host ? `${displayName(host)}’s group` : 'Group'} · ${approvedMembers(g).length} of ${g.capacity}`}
            hint={g.id === myGroup?.id ? 'You’re in this one' : g.joinMode === 'approval' ? 'Host approves each person' : 'Open to join'}
            onPress={() => openGroup(g.id)} />;
        })}
        {picked && (myGroup
          ? !pickedGroups.some((g) => g.id === myGroup.id) && <SheetItem label="Open your group" onPress={() => openGroup(myGroup.id)} />
          : <SheetItem label={`Start a group at ${showTime(picked.startsAt, pickedTz)}`} hint="Pick size and who can join next" onPress={() => startAt(picked)} />)}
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
  thSub: { color: color.mute, fontFamily: font.regular, fontSize: 13, marginBottom: 4 },
  fmt: { marginTop: 8 },
  fmtHead: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginBottom: 6 },
  fmtName: { color: color.mute, fontFamily: font.bold, fontSize: 12, letterSpacing: 0.8, textTransform: 'uppercase' },
  fmtPremium: { color: color.ink },
  fmtBlurb: { color: color.mute, fontFamily: font.regular, fontSize: 12, flexShrink: 1 },
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  time: {
    minWidth: 76, alignItems: 'center', borderWidth: 1, borderColor: color.line, borderRadius: 10,
    paddingVertical: 8, paddingHorizontal: 10, backgroundColor: color.field,
  },
  timeGroups: { borderColor: color.acc },
  timeText: { color: color.ink, fontFamily: font.semibold, fontSize: 15 },
  timeCount: { color: color.acc, fontFamily: font.semibold, fontSize: 11, marginTop: 1 },
  link: { color: color.ink, fontFamily: font.semibold, fontSize: 14, marginBottom: 4, textDecorationLine: 'underline' },
});
