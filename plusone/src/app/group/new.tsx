import { useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Screen } from '../../components/Screen';
import { useToast } from '../../components/Toast';
import { BackButton, Button, ErrorView, Field, H1, Loading, Note, Seg, Sub } from '../../components/ui';
import { friendlyError } from '../../data';
import { useCreateGroup, useShowtime } from '../../data/hooks';
import { color, font } from '../../lib/theme';
import { whenLabel } from '../../lib/time';
import { VIBE_TAGS, type JoinMode, type Visibility } from '../../lib/types';

const MAX_TAGS = 5;

/** Start a group for one showtime: size, who can join, public or private, vibe, note. */
export default function NewGroupScreen() {
  const { showtimeId } = useLocalSearchParams<{ showtimeId: string }>();
  const st = useShowtime(showtimeId);
  const create = useCreateGroup();
  const toast = useToast();

  const [capacity, setCapacity] = useState(6);
  const [joinMode, setJoinMode] = useState<JoinMode>('open');
  const [visibility, setVisibility] = useState<Visibility>('public');
  const [tags, setTags] = useState<string[]>(['Drinks after']);
  const [note, setNote] = useState('');

  if (st.isPending) return <Screen><BackButton /><Loading /></Screen>;
  if (st.isError) return <Screen><BackButton /><ErrorView message="This showtime isn’t available." /></Screen>;

  const toggleTag = (t: string) => setTags((cur) =>
    cur.includes(t) ? cur.filter((x) => x !== t) : cur.length >= MAX_TAGS ? cur : [...cur, t]);

  const submit = () => create.mutate({ showtimeId, capacity, joinMode, visibility, tags, note }, {
    onSuccess: (id) => {
      router.replace(`/group/${id}`);
      toast(visibility === 'private' ? 'Group created. Share the invite link.' : 'Your group is live');
    },
    onError: (e) => toast(friendlyError(e)),
  });

  return (
    <Screen keyboard>
      <BackButton />
      <H1>Start a group</H1>
      <Sub>{st.data.movie.title} · {st.data.theater.name} · {whenLabel(st.data.startsAt)}</Sub>

      <Field label="Group size">
        <Seg options={[2, 4, 6, 8].map((n) => ({ value: n, label: `Up to ${n}` }))} isOn={(v) => v === capacity} onToggle={setCapacity} />
      </Field>

      <Field label="Who can find it">
        <Seg<Visibility>
          options={[{ value: 'public', label: 'Public' }, { value: 'private', label: 'Private · invite link' }]}
          isOn={(v) => v === visibility} onToggle={setVisibility} />
      </Field>

      <Field label="Who can join">
        <Seg<JoinMode>
          options={[{ value: 'open', label: 'Anyone verified' }, { value: 'approval', label: 'I approve each person' }]}
          isOn={(v) => v === joinMode} onToggle={setJoinMode} />
      </Field>

      <Field label={`Vibe · up to ${MAX_TAGS}`}>
        <Seg options={VIBE_TAGS.map((t) => ({ value: t, label: t }))} isOn={(v) => tags.includes(v)} onToggle={toggleTag} />
      </Field>

      <Field label="Note for the group (optional)">
        <TextInput value={note} onChangeText={setNote} placeholder="Meet at concessions 15 min early" placeholderTextColor={color.mute}
          maxLength={280} style={s.input} accessibilityLabel="Note for the group" />
      </Field>

      <Button label={visibility === 'public' ? 'Post public group' : 'Create private group'} loading={create.isPending} onPress={submit} />
      <Note>Groups always meet inside the theater.</Note>
    </Screen>
  );
}

const s = StyleSheet.create({
  input: {
    backgroundColor: color.field, borderWidth: 1, borderColor: color.line, borderRadius: 12, paddingHorizontal: 12,
    minHeight: 46, fontSize: 16, color: color.ink, fontFamily: font.regular,
  },
});
