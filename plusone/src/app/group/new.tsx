import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Screen } from '../../components/Screen';
import { useToast } from '../../components/Toast';
import { PosterArt } from '../../components/art';
import { SizeSlider } from '../../components/SizeSlider';
import { BackButton, Button, ErrorView, Field, H1, Loading, Note, Seg, Sub } from '../../components/ui';
import { friendlyError } from '../../data';
import { chainName, openTickets } from '../../lib/chains';
import { useCreateGroup, useMovies, useMyTheaters, useShowtimes, useTheaters } from '../../data/hooks';
import { formatSections } from '../../lib/formats';
import { color, font } from '../../lib/theme';
import { parseShowTime, showDayKey, showTime, showWallTime, upcomingDays, whenLabel } from '../../lib/time';
import type { JoinMode, Visibility } from '../../lib/types';

/**
 * Start a group. Coming from a showtime you tapped, the film, theater, day and time are already set (shown as a
 * summary you can change); otherwise the host picks one of the theaters near them, the day and the time (tapping
 * one of the listed times, or typing one that isn't listed). Then size, who can find it, who can join, and a note.
 */
export default function NewGroupScreen() {
  const params = useLocalSearchParams<{ movieId: string; day?: string; theaterId?: string; time?: string }>();
  const movie = useMovies().data?.find((m) => m.id === params.movieId);
  const nearby = useMyTheaters();
  // A showtime you tapped can be at a theater outside your nearest 10 (opened from a shared link).
  const all = useTheaters();
  const prefilled = !!(params.theaterId && params.day && params.time);
  const [editing, setEditing] = useState(!prefilled);
  const extra = params.theaterId && nearby.data && !nearby.data.some((n) => n.theater.id === params.theaterId)
    ? all.data?.find((t) => t.id === params.theaterId) : undefined;
  const theaters = { ...nearby, data: nearby.data && [...nearby.data.map((n) => n.theater), ...(extra ? [extra] : [])] };
  const times = useShowtimes({ movieId: params.movieId, theaterIds: theaters.data?.map((t) => t.id) }, !!theaters.data);
  const create = useCreateGroup();
  const toast = useToast();
  const days = upcomingDays(7);

  const [theaterId, setTheaterId] = useState(params.theaterId ?? '');
  const [day, setDay] = useState(params.day && days.some((d) => d.key === params.day) ? params.day : days[0].key);
  const [time, setTime] = useState(params.time ?? '');
  const [capacity, setCapacity] = useState(4);
  const [joinMode, setJoinMode] = useState<JoinMode>('open');
  const [visibility, setVisibility] = useState<Visibility>('private');
  const [note, setNote] = useState('');

  if (nearby.isPending || !movie) return <Screen><BackButton /><Loading /></Screen>;
  if (nearby.isError || !theaters.data) return <Screen><BackButton /><ErrorView message="Couldn’t load theaters." onRetry={() => nearby.refetch()} /></Screen>;

  const theater = theaters.data.find((t) => t.id === theaterId);
  const tz = theater?.tz;
  const hm = parseShowTime(time);
  // The time typed is the theater's local time.
  const startsAt = hm ? showWallTime(day, hm[0], hm[1], tz) : null;
  const past = !!startsAt && startsAt.getTime() < Date.now() + 5 * 60_000;
  const ready = !!theater && !!startsAt && !past;

  // The listed times for the chosen day, per theater (empty until the sync has run).
  const tzOf = (id: string) => theaters.data!.find((t) => t.id === id)?.tz;
  const onDay = (times.data ?? []).filter((t) => showDayKey(t.startsAt, tzOf(t.theaterId)) === day);
  const countAt = (id: string) => onDay.filter((t) => t.theaterId === id).length;
  const listed = theater ? onDay.filter((t) => t.theaterId === theater.id) : [];
  const picked = startsAt?.toISOString();
  const pickedFormat = listed.find((t) => t.startsAt === picked)?.format;
  // Came from a time that's no longer valid (it started): show the full form.
  const summary = !editing && ready;

  const submit = () => {
    if (!theater) return toast('Pick a theater');
    if (!startsAt) return toast('Enter the showtime, like 7:30pm');
    if (past) return toast('That showtime has already started');
    create.mutate({ movieId: movie.id, theaterId: theater.id, startsAt: startsAt.toISOString(), capacity, joinMode, visibility, note }, {
      onSuccess: (id) => {
        router.replace(`/group/${id}`);
        toast(visibility === 'private' ? 'Your friends can see it now' : 'Your group is live');
      },
      onError: (e) => toast(friendlyError(e)),
    });
  };

  return (
    <Screen keyboard>
      <BackButton />
      <H1>Start a group</H1>
      {!summary && <Sub>{movie.title}</Sub>}

      {summary ? (
        <View style={s.summary} accessible accessibilityLabel={`${movie.title}, ${whenLabel(startsAt!.toISOString(), undefined, tz)}, ${theater!.name}`}>
          <PosterArt movie={movie} style={s.summaryPoster} titleSize={9} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={s.summaryTitle} numberOfLines={2}>{movie.title}</Text>
            <Text style={s.summaryWhen}>{whenLabel(startsAt!.toISOString(), undefined, tz)}</Text>
            <Text style={s.thSub} numberOfLines={1}>{theater!.name}{pickedFormat && pickedFormat !== 'Standard' ? ` · ${pickedFormat}` : ''}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Change showtime" hitSlop={10} onPress={() => setEditing(true)}>
            <Text style={s.change}>Change</Text>
          </Pressable>
        </View>
      ) : (
        <>
      <Field label="Theater">
        {theaters.data.map((t) => {
          const on = t.id === theaterId;
          return (
            <Pressable key={t.id} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={t.name}
              onPress={() => setTheaterId(t.id)} style={[s.theater, on && s.theaterOn]}>
              <View style={[s.radio, on && s.radioOn]} />
              <View style={{ flex: 1 }}>
                <Text style={s.thName}>{t.name}</Text>
                <Text style={s.thSub}>{t.neighborhood}{nearby.data!.find((n) => n.theater.id === t.id)?.miles != null ? ` · ${nearby.data!.find((n) => n.theater.id === t.id)!.miles!.toFixed(1)} mi` : ''}{countAt(t.id) ? ` · ${countAt(t.id)} ${countAt(t.id) === 1 ? 'time' : 'times'}` : ''}</Text>
              </View>
            </Pressable>
          );
        })}
        </Field>

        <Field label="Day">
        <Seg options={days.map((d) => ({ value: d.key, label: d.label === 'Today' || d.label === 'Tomorrow' ? d.label : `${d.label} ${d.date.split(' ')[1]}` }))}
          isOn={(v) => v === day} onToggle={setDay} />
        </Field>

        <Field label="Showtime">
        {formatSections(listed).map((sec) => (
          <View key={sec.format} style={{ marginBottom: 8 }}>
            <Text style={[s.fmtName, sec.premium && { color: color.ink }]}>{sec.format}</Text>
            <View style={s.times}>
              {sec.times.map((t) => {
                const on = t.startsAt === picked;
                const at = showTime(t.startsAt, tz);
                return (
                  <Pressable key={t.id} accessibilityRole="radio" accessibilityState={{ checked: on }}
                    accessibilityLabel={`${at} ${sec.format}`} onPress={() => setTime(at)} style={[s.time, on && s.timeOn]}>
                    <Text style={[s.timeText, on && s.timeTextOn]}>{at}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
        {theater && !times.isPending && listed.length === 0 && (
          <Text style={[s.hint, { marginTop: 0, marginBottom: 8 }]}>No times listed for this day here yet. Type the time from {theater ? chainName(theater.chain) : 'the theater’s site'}.</Text>
        )}
        {listed.length > 0 && <Text style={[s.hint, { marginTop: 0, marginBottom: 6 }]}>Not listed? Type it:</Text>}
        <TextInput value={time} onChangeText={setTime} placeholder="7:30pm" placeholderTextColor={color.mute}
          style={s.input} accessibilityLabel="Showtime" autoCapitalize="none" autoCorrect={false} maxLength={8} />
        <Text style={[s.hint, (past || (time.trim() && !hm)) && { color: color.acc }]}>
          {!time.trim() ? (theater ? (listed.length ? 'Tap a time above.' : `The time on ${chainName(theater.chain)} for this film at your theater.`) : 'Pick a theater to see its times.')
            : !hm ? 'Use a time like 7:30pm'
            : past ? 'That showtime has already started.'
            : `${whenLabel(startsAt!.toISOString(), undefined, tz)}${theater ? ` · ${theater.name}` : ''}`}
        </Text>
        <Pressable accessibilityRole="link" hitSlop={8}
          onPress={() => openTickets(theater)}>
          <Text style={s.link}>Check times on {theater ? chainName(theater.chain) : 'the theater’s site'} ↗</Text>
        </Pressable>
        </Field>

        </>
      )}

      <Field label={`Group size · up to ${capacity} people`}>
        <SizeSlider value={capacity} min={2} max={8} onChange={setCapacity} label="Group size" />
        <Sub style={{ marginTop: 4 }}>You plus up to {capacity - 1} {capacity === 2 ? 'other' : 'others'}.</Sub>
      </Field>

      <Field label="Who can find it">
        <Seg<Visibility>
          options={[{ value: 'private', label: 'Private · friends' }, { value: 'public', label: 'Public · anyone' }]}
          isOn={(v) => v === visibility} onToggle={setVisibility} />
        <Sub style={{ marginTop: 6 }}>{visibility === 'private'
          ? 'Shows up next to your name in your friends’ Friends tab. You can make it public later.'
          : 'Anyone on PlusOne can find it on this film’s page.'}</Sub>
      </Field>

      <Field label="Who can join">
        <Seg<JoinMode>
          options={[
            { value: 'open', label: visibility === 'private' ? 'Friends join right away' : 'Anyone can join' },
            { value: 'approval', label: 'I approve each person' },
          ]}
          isOn={(v) => v === joinMode} onToggle={setJoinMode} />
      </Field>

      <Field label="Note for the group (optional)">
        <TextInput value={note} onChangeText={setNote} placeholder="Meet at concessions 15 min early" placeholderTextColor={color.mute}
          maxLength={280} style={s.input} accessibilityLabel="Note for the group" />
      </Field>

      <Button label={visibility === 'public' ? 'Post public group' : 'Start private group'} loading={create.isPending}
        disabled={!ready} onPress={submit} />
      <Note>Groups always meet inside the theater.</Note>
    </Screen>
  );
}

const s = StyleSheet.create({
  input: {
    backgroundColor: color.field, borderWidth: 1, borderColor: color.line, borderRadius: 12, paddingHorizontal: 12,
    minHeight: 46, fontSize: 16, color: color.ink, fontFamily: font.regular,
  },
  theater: {
    flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: color.line, borderRadius: 12,
    paddingVertical: 10, paddingHorizontal: 12, marginBottom: 8, backgroundColor: color.field,
  },
  theaterOn: { borderColor: color.acc },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: color.mute },
  radioOn: { borderColor: color.acc, backgroundColor: color.acc },
  thName: { color: color.ink, fontFamily: font.semibold, fontSize: 15 },
  thSub: { color: color.mute, fontFamily: font.regular, fontSize: 13 },
  hint: { color: color.mute, fontFamily: font.regular, fontSize: 13, marginTop: 6 },
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  time: {
    minWidth: 76, alignItems: 'center', borderWidth: 1, borderColor: color.line, borderRadius: 10,
    paddingVertical: 8, paddingHorizontal: 10, backgroundColor: color.field,
  },
  timeOn: { borderColor: color.acc, backgroundColor: color.acc },
  timeText: { color: color.ink, fontFamily: font.semibold, fontSize: 15 },
  fmtName: { color: color.mute, fontFamily: font.bold, fontSize: 12, letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 6 },
  timeTextOn: { color: color.accInk },
  summary: {
    flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12, marginBottom: 4, padding: 12,
    backgroundColor: color.card, borderWidth: 1, borderColor: color.line, borderRadius: 14,
  },
  summaryPoster: { width: 48, height: 72, borderRadius: 8 },
  summaryTitle: { color: color.ink, fontFamily: font.bold, fontSize: 17 },
  summaryWhen: { color: color.ink, fontFamily: font.semibold, fontSize: 15 },
  change: { color: color.acc, fontFamily: font.semibold, fontSize: 15 },
  link: { color: color.ink, fontFamily: font.semibold, fontSize: 14, marginTop: 8, textDecorationLine: 'underline' },
});
