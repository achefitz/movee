import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Hero, PosterArt } from '../../../../components/art';
import { GroupCard } from '../../../../components/GroupCard';
import { Screen } from '../../../../components/Screen';
import { Sheet, SheetItem } from '../../../../components/Sheet';
import { StarButton } from '../../../../components/StarButton';
import { BackButton, Button, ErrorView, H2, Loading, Note, Sub } from '../../../../components/ui';
import { useGroups, useMovies, useMyGroups, useMyTheaters, useShowtimes } from '../../../../data/hooks';
import { appName, buyLabel, openTickets, shortTheaterName } from '../../../../lib/chains';
import { useSignedInAction } from '../../../../lib/authGate';
import { color, font, space } from '../../../../lib/theme';
import { formatSections } from '../../../../lib/formats';
import { useTheaterPref } from '../../../../lib/theaterPref';
import { isLateShow, runtime, showDayKey, showTime, upcomingDays, zoneSuffix } from '../../../../lib/time';
import { approvedMembers, displayName, type Showtime } from '../../../../lib/types';

const miles = (m: number) => `${m < 10 ? m.toFixed(1) : Math.round(m)} mi`;

/**
 * Movie detail, laid out like the AMC app: the film stays pinned at the top as you scroll, with the
 * day picker under it. Each theater gets its own section (distance, ☆ to star it) with its times
 * split by format, premium screens first. Tap a time to see who's going, start a group or buy tickets
 * on the theater's own site (AMC, Regal, Cinemark or Alamo).
 * Shows before 4am are listed under the night before.
 */
export default function MovieScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const movie = useMovies().data?.find((m) => m.id === id);
  const mineTheaters = useMyTheaters();
  const near = (mineTheaters.data ?? []).map((n) => n.theater);
  const info = (theaterId: string) => mineTheaters.data?.find((n) => n.theater.id === theaterId);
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
  // The compact title bar appears once the big poster has scrolled away.
  const [heroBottom, setHeroBottom] = useState(260);
  const [collapsed, setCollapsed] = useState(false);

  const counts = useMemo(() => {
    const c = new Map<string, number>();
    for (const g of groups.data ?? []) {
      const k = showDayKey(g.showtime.startsAt, g.showtime.theater.tz);
      c.set(k, (c.get(k) ?? 0) + 1);
    }
    return c;
  }, [groups.data]);
  const groupsOn = (groups.data ?? []).filter((g) => showDayKey(g.showtime.startsAt, g.showtime.theater.tz) === day);
  const groupsAt = (showtimeId: string) => (groups.data ?? []).filter((g) => g.showtime.id === showtimeId);
  const dayName = days.find((d) => d.key === day) ?? days[0];
  const label = dayName.label === 'Today' || dayName.label === 'Tomorrow' ? dayName.label.toLowerCase() : `on ${dayName.label}`;

  // Your chosen theater first (or only, until you ask for all), then starred ones, then by distance.
  const pinned = near.find((t) => t.id === pref) ?? null;
  const onDay = (times.data ?? []).filter((t) => showDayKey(t.startsAt, tzOf(t.theaterId)) === day);
  const byTheater = near
    .filter((t) => !pinned || allTheaters || t.id === pinned.id)
    .sort((a, b) => Number(b.id === pinned?.id) - Number(a.id === pinned?.id))
    .map((t) => ({ theater: t, times: onDay.filter((s) => s.theaterId === t.id) }))
    .filter((x) => x.times.length);
  const elsewhere = pinned && !allTheaters ? new Set(onDay.filter((s) => s.theaterId !== pinned.id).map((s) => s.theaterId)).size : 0;

  if (!movie) return <Screen tabs><BackButton /><Loading /></Screen>;
  const meta = [movie.rerelease && 'Back in theaters', movie.genre, movie.rating, runtime(movie.runtimeMin)].filter(Boolean).join(' · ');
  const pickedTheater = picked ? near.find((t) => t.id === picked.theaterId) ?? null : null;
  const pickedTz = pickedTheater?.tz;
  const pickedGroups = picked ? groupsAt(picked.id) : [];
  const myGroup = picked ? mine?.find((g) => g.showtime.id === picked.id) : undefined;
  const startAt = (st: Showtime) => {
    setPicked(null);
    signedIn(() => router.push({ pathname: '/group/new', params: {
      movieId: id, theaterId: st.theaterId, day: showDayKey(st.startsAt, tzOf(st.theaterId)), time: showTime(st.startsAt, tzOf(st.theaterId)),
    } }));
  };
  const startOwn = () => signedIn(() => router.push({ pathname: '/group/new', params: { movieId: id, day, ...(pinned ? { theaterId: pinned.id } : {}) } }));
  const openGroup = (groupId: string) => { setPicked(null); router.push(`/group/${groupId}`); };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: color.bg }} edges={['top']}>
      <ScrollView stickyHeaderIndices={[1]} scrollEventThrottle={16} keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 32 }}
        onScroll={(e) => {
          const past = e.nativeEvent.contentOffset.y > heroBottom - 8;
          if (past !== collapsed) setCollapsed(past);
        }}>
        <View style={{ paddingHorizontal: space.page }} onLayout={(e) => setHeroBottom(e.nativeEvent.layout.y + e.nativeEvent.layout.height)}>
          <BackButton />
          <Hero movie={movie}>
            <Text style={s.heroMeta}>{meta}</Text>
          </Hero>
        </View>

        {/* Pinned while you scroll: the film (once the poster is out of view) and the days. */}
        <View style={s.sticky}>
          {collapsed && (
            <View style={s.bar} accessibilityRole="header" accessibilityLabel={movie.title}>
              <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={10}
                onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}>
                <Text style={s.barBack}>‹</Text>
              </Pressable>
              <PosterArt movie={movie} style={s.barPoster} titleSize={6} />
              <View style={{ flex: 1 }}>
                <Text style={s.barTitle} numberOfLines={1}>{movie.title}</Text>
                <Text style={s.barMeta} numberOfLines={1}>{meta}</Text>
              </View>
            </View>
          )}
          <ScrollView horizontal showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8, paddingHorizontal: space.page, paddingVertical: 10 }}>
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
        </View>

        <View style={{ paddingHorizontal: space.page }}>
          <H2>Showtimes {label}</H2>
          {mineTheaters.isPending || (near.length && times.isPending) ? <Loading />
            : times.isError ? <ErrorView message="Couldn’t load showtimes." onRetry={() => times.refetch()} />
            : byTheater.length ? byTheater.map(({ theater, times: list }, i) => {
              const where = [info(theater.id)?.miles != null && miles(info(theater.id)!.miles!), theater.neighborhood || theater.city]
                .filter(Boolean).join(' · ');
              const zone = zoneSuffix(list[0].startsAt, theater.tz);
              return (
                <View key={theater.id} style={[s.theater, i === 0 && s.theaterFirst]}>
                  <View style={s.thHead}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.thName}>{theater.name}</Text>
                      <Text style={s.thSub}>{where}{zone && ` · times in${zone}`}</Text>
                    </View>
                    <StarButton theater={theater} size={22} />
                  </View>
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
                          const late = isLateShow(st.startsAt, theater.tz);
                          return (
                            <Pressable key={st.id} accessibilityRole="button"
                              accessibilityLabel={`${at}${late ? ' late night' : ''}${zoneSuffix(st.startsAt, theater.tz)} ${sec.format}${n ? `, ${n} group${n > 1 ? 's' : ''}` : ''}`}
                              onPress={() => setPicked(st)} style={({ pressed }) => [s.time, n > 0 && s.timeGroups, pressed && { opacity: 0.7 }]}>
                              <Text style={s.timeText}>{at}</Text>
                              {late && <Text style={s.timeLate}>late night</Text>}
                              {n > 0 && <Text style={s.timeCount}>{n} group{n > 1 ? 's' : ''}</Text>}
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  ))}
                </View>
              );
            })
            : <Sub style={{ marginBottom: 8 }}>No times listed {pinned && !allTheaters ? `at ${shortTheaterName(pinned.name)} ` : ''}{label}.</Sub>}
          {pinned && (
            <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setAllTheaters((v) => !v)} style={{ marginTop: 4 }}>
              <Text style={s.link}>{allTheaters ? `Only ${shortTheaterName(pinned.name)}` : `Show all your theaters${elsewhere ? ` (${elsewhere} more)` : ''}`}</Text>
            </Pressable>
          )}

          <H2>{groupsOn.length ? `Going ${label}` : `Nobody’s going ${label} yet`}</H2>
          {groups.isPending ? <Loading />
            : groups.isError ? <ErrorView message="Couldn’t load groups." onRetry={() => groups.refetch()} />
            : groupsOn.length ? groupsOn.map((g) => <GroupCard key={g.id} group={g} showTime />)
            : <Sub style={{ marginBottom: 12 }}>Tap a showtime above to start a group, and friends can join.</Sub>}

          <Button label="Time not listed? Start a group" variant="ghost" style={{ marginTop: 8 }} onPress={startOwn} />
          <Note>Showtimes via Google, refreshed every day or two. Tickets are bought on each theater’s own site. ☆ a theater to keep it at the top.</Note>
        </View>
      </ScrollView>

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
        {picked && <SheetItem label={buyLabel(pickedTheater)} hint={`Opens ${appName(pickedTheater)} if you have it`} onPress={() => { setPicked(null); openTickets(pickedTheater); }} />}
      </Sheet>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  heroMeta: { color: color.ink, fontFamily: font.medium, fontSize: 14, marginTop: 6 },
  sticky: { backgroundColor: color.bg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.line },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: space.page, paddingTop: 6 },
  barBack: { color: color.ink, fontSize: 28, lineHeight: 30, paddingRight: 2 },
  barPoster: { width: 30, height: 45, borderRadius: 5, padding: 2 },
  barTitle: { color: color.ink, fontFamily: font.bold, fontSize: 16 },
  barMeta: { color: color.mute, fontFamily: font.regular, fontSize: 12 },
  day: { borderWidth: 1, borderColor: color.line, borderRadius: 10, paddingVertical: 6, paddingHorizontal: 12, minHeight: 44 },
  dayOn: { backgroundColor: color.ink, borderColor: color.ink },
  dayLabel: { color: color.ink, fontFamily: font.bold, fontSize: 13, lineHeight: 16 },
  dayDate: { color: color.ink, fontFamily: font.regular, fontSize: 13, lineHeight: 16 },
  dayCount: { color: color.acc, fontFamily: font.semibold, fontSize: 11, lineHeight: 14 },
  dayInk: { color: '#111' },
  // One roomy section per theater, divided by a line, like the AMC app.
  theater: { paddingTop: 20, paddingBottom: 22, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  theaterFirst: { borderTopWidth: 0, paddingTop: 4 },
  thHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 4 },
  thName: { color: color.ink, fontFamily: font.bold, fontSize: 18, lineHeight: 23 },
  thSub: { color: color.mute, fontFamily: font.regular, fontSize: 13, marginTop: 2 },
  fmt: { marginTop: 18 },
  fmtHead: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginBottom: 10 },
  fmtName: { color: color.mute, fontFamily: font.bold, fontSize: 12, letterSpacing: 0.8, textTransform: 'uppercase' },
  fmtPremium: { color: color.ink },
  fmtBlurb: { color: color.mute, fontFamily: font.regular, fontSize: 12, flexShrink: 1 },
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  time: {
    minWidth: 92, alignItems: 'center', borderWidth: 1, borderColor: color.line, borderRadius: 10,
    paddingVertical: 11, paddingHorizontal: 12, backgroundColor: color.field,
  },
  timeGroups: { borderColor: color.acc },
  timeText: { color: color.ink, fontFamily: font.semibold, fontSize: 16 },
  timeLate: { color: color.mute, fontFamily: font.regular, fontSize: 11, marginTop: 1 },
  timeCount: { color: color.acc, fontFamily: font.semibold, fontSize: 11, marginTop: 1 },
  link: { color: color.ink, fontFamily: font.semibold, fontSize: 14, marginBottom: 4, textDecorationLine: 'underline' },
});
