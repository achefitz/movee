import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Screen } from '../../components/Screen';
import { useToast } from '../../components/Toast';
import { BackButton, Button, ErrorView, Field, H1, Loading, Note, Seg, Sub } from '../../components/ui';
import { friendlyError } from '../../data';
import { openAmc } from '../../lib/amc';
import { useCreateGroup, useMovies, useNearbyTheaters, useShowtimes } from '../../data/hooks';
import { formatSections } from '../../lib/formats';
import { color, font } from '../../lib/theme';
import { dayKey, parseShowTime, showTime, upcomingDays, wallTime, whenLabel } from '../../lib/time';
import type { JoinMode, Visibility } from '../../lib/types';

/**
 * Start a group: the host picks one of the AMC theaters near them, the day and time they're going (tapping one of AMC's
 * times, or typing one that isn't listed), then size, who can find it, who can join, and a note.
 */
export default function NewGroupScreen() {
  const params = useLocalSearchParams<{ movieId: string; day?: string; theaterId?: string; time?: string }>();
  const movie = useMovies().data?.find((m) => m.id === params.movieId);
  const nearby = useNearbyTheaters();
  const theaters = { ...nearby, data: nearby.data?.map((n) => n.theater) };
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
  const startsAt = hm ? wallTime(day, hm[0], hm[1], tz) : null;
  const past = !!startsAt && startsAt.getTime() < Date.now() + 5 * 60_000;
  const ready = !!theater && !!startsAt && !past;

  // AMC's listed times for the chosen day, per theater (empty until the sync has run).
  const tzOf = (id: string) => theaters.data!.find((t) => t.id === id)?.tz;
  const onDay = (times.data ?? []).filter((t) => dayKey(t.startsAt, tzOf(t.theaterId)) === day);
  const countAt = (id: string) => onDay.filter((t) => t.theaterId === id).length;
  const listed = theater ? onDay.filter((t) => t.theaterId === theater.id) : [];
  const picked = startsAt?.toISOString();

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
      <Sub>{movie.title}</Sub>

      <Field label="Theater">
        {theaters.data.map((t) => {
          const on = t.id === theaterId;
          return (
            <Pressable key={t.id} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={t.name}
              onPress={() => setTheaterId(t.id)} style={[s.theater, on && s.theaterOn]}>
              <View style={[s.radio, on && s.radioOn]} />
              <View style={{ flex: 1 }}>
                <Text style={s.thName}>{t.name}</Text>
                <Text style={s.thSub}>{t.neighborhood}{nearby.data!.find((n) => n.theater.id === t.id) ? ` · ${nearby.data!.find((n) => n.theater.id === t.id)!.miles.toFixed(1)} mi` : ''}{countAt(t.id) ? ` · ${countAt(t.id)} ${countAt(t.id) === 1 ? 'time' : 'times'}` : ''}</Text>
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
          <Text style={[s.hint, { marginTop: 0, marginBottom: 8 }]}>No AMC times listed for this day here yet. Type the time from AMC.</Text>
        )}
        {listed.length > 0 && <Text style={[s.hint, { marginTop: 0, marginBottom: 6 }]}>Not listed? Type it:</Text>}
        <TextInput value={time} onChangeText={setTime} placeholder="7:30pm" placeholderTextColor={color.mute}
          style={s.input} accessibilityLabel="Showtime" autoCapitalize="none" autoCorrect={false} maxLength={8} />
        <Text style={[s.hint, (past || (time.trim() && !hm)) && { color: color.acc }]}>
          {!time.trim() ? (theater ? (listed.length ? 'Tap a time above.' : 'The time on AMC for this film at your theater.') : 'Pick a theater to see its times.')
            : !hm ? 'Use a time like 7:30pm'
            : past ? 'That showtime has already started.'
            : `${whenLabel(startsAt!.toISOString(), undefined, tz)}${theater ? ` · ${theater.name}` : ''}`}
        </Text>
        <Pressable accessibilityRole="link" hitSlop={8}
          onPress={() => openAmc(theater)}>
          <Text style={s.link}>Check times on AMC ↗</Text>
        </Pressable>
      </Field>

      <Field label="Group size">
        <Seg options={[2, 4, 6, 8].map((n) => ({ value: n, label: `Up to ${n}` }))} isOn={(v) => v === capacity} onToggle={setCapacity} />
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
  link: { color: color.ink, fontFamily: font.semibold, fontSize: 14, marginTop: 8, textDecorationLine: 'underline' },
});
