import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Screen } from '../../components/Screen';
import { useToast } from '../../components/Toast';
import { BackButton, Button, ErrorView, Field, H1, Loading, Note, Seg, Sub } from '../../components/ui';
import { friendlyError } from '../../data';
import { useCreateGroup, useMovies, useTheaters } from '../../data/hooks';
import { color, font } from '../../lib/theme';
import { nyWallTime, parseShowTime, upcomingDays, whenLabel } from '../../lib/time';
import type { JoinMode, Visibility } from '../../lib/types';

/**
 * Start a group: the host picks the AMC theater, day and time they're going (checked on AMC),
 * then size, who can find it, who can join, and a note.
 */
export default function NewGroupScreen() {
  const params = useLocalSearchParams<{ movieId: string; day?: string; theaterId?: string; time?: string }>();
  const movie = useMovies().data?.find((m) => m.id === params.movieId);
  const theaters = useTheaters();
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

  if (theaters.isPending || !movie) return <Screen><BackButton /><Loading /></Screen>;
  if (theaters.isError) return <Screen><BackButton /><ErrorView message="Couldn’t load theaters." onRetry={() => theaters.refetch()} /></Screen>;

  const theater = theaters.data.find((t) => t.id === theaterId);
  const hm = parseShowTime(time);
  const startsAt = hm ? nyWallTime(day, hm[0], hm[1]) : null;
  const past = !!startsAt && startsAt.getTime() < Date.now() + 5 * 60_000;
  const ready = !!theater && !!startsAt && !past;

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
                <Text style={s.thSub}>{t.neighborhood}</Text>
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
        <TextInput value={time} onChangeText={setTime} placeholder="7:30pm" placeholderTextColor={color.mute}
          style={s.input} accessibilityLabel="Showtime" autoCapitalize="none" autoCorrect={false} maxLength={8} />
        <Text style={[s.hint, (past || (time.trim() && !hm)) && { color: color.acc }]}>
          {!time.trim() ? 'The time on AMC for this film at your theater.'
            : !hm ? 'Use a time like 7:30pm'
            : past ? 'That showtime has already started.'
            : `${whenLabel(startsAt!.toISOString())}${theater ? ` · ${theater.name}` : ''}`}
        </Text>
        <Pressable accessibilityRole="link" hitSlop={8}
          onPress={() => Linking.openURL(theater?.ticketUrl ?? 'https://www.amctheatres.com/movie-theatres/new-york-city')}>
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
  link: { color: color.ink, fontFamily: font.semibold, fontSize: 14, marginTop: 8, textDecorationLine: 'underline' },
});
