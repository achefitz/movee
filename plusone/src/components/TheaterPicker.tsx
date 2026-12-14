import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { Check } from './icons';
import { useToast } from './Toast';
import { Button, ErrorView, Loading } from './ui';
import { backend, friendlyError } from '../data';
import { qk, useNearbyTheaters } from '../data/hooks';
import { color, font } from '../lib/theme';
import { setTheaterPref, setZip, usePlace } from '../lib/theaterPref';
import type { NearbyTheater } from '../lib/types';

const miles = (m: number) => `${m < 10 ? m.toFixed(1) : Math.round(m)} mi`;

/**
 * Your ZIP, then the 10 nearest AMC theaters as a vertical list. Picking one collapses the list to
 * that theater (tap "Change" to see them all again). `onPicked(started)` says whether the server
 * began fetching that theater's showtimes for the first time.
 */
export function TheaterPicker({ onPicked }: { onPicked?: (theaterId: string | null, started: boolean) => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const place = usePlace();
  const nearby = useNearbyTheaters();
  const [editingZip, setEditingZip] = useState(false);
  const [zipText, setZipText] = useState('');
  const [checking, setChecking] = useState(false);
  const [open, setOpen] = useState(place.theaterId === null);

  const askZip = !place.zip || editingZip;
  const selected = nearby.data?.find((n) => n.theater.id === place.theaterId) ?? null;

  const submitZip = async () => {
    const zip = zipText.trim();
    if (!/^\d{5}$/.test(zip)) return toast('Enter a 5-digit ZIP code');
    setChecking(true);
    try {
      await qc.fetchQuery({ queryKey: qk.nearby(zip), queryFn: () => backend.nearbyTheaters(zip), staleTime: 24 * 3_600_000 });
      setZip(zip);
      setEditingZip(false);
      setOpen(true);
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setChecking(false);
    }
  };

  const pick = (id: string | null) => {
    setTheaterPref(id);
    setOpen(false);
    if (!id) return onPicked?.(null, false);
    backend.noteTheaterPick(id).then((started) => onPicked?.(id, started)).catch(() => onPicked?.(id, false));
  };

  return (
    <View style={s.wrap}>
      {askZip ? (
        <View style={s.zipRow}>
          <TextInput value={zipText} onChangeText={(v) => setZipText(v.replace(/\D/g, '').slice(0, 5))} inputMode="numeric"
            autoComplete="postal-code" textContentType="postalCode" maxLength={5} placeholder="Your ZIP code"
            placeholderTextColor={color.mute} style={s.zipInput} accessibilityLabel="ZIP code" onSubmitEditing={submitZip}
            returnKeyType="search" autoFocus={editingZip} />
          <Button compact label="Find AMCs" loading={checking} onPress={submitZip} disabled={zipText.length !== 5} />
          {editingZip && <Button compact variant="ghost" label="Cancel" onPress={() => setEditingZip(false)} />}
        </View>
      ) : (
        <View style={s.headRow}>
          <Text style={s.head}>AMC theaters near {place.zip}</Text>
          <Pressable accessibilityRole="button" onPress={() => { setZipText(''); setEditingZip(true); }} hitSlop={8}>
            <Text style={s.link}>Change ZIP</Text>
          </Pressable>
        </View>
      )}
      {!place.zip && !editingZip && <Text style={s.hint}>Showing Manhattan until you enter your ZIP.</Text>}

      {nearby.isPending ? <Loading />
        : nearby.isError ? <ErrorView message="Couldn’t load theaters." onRetry={() => nearby.refetch()} />
        : !open ? (
          <View style={s.list}>
            <Row label={selected ? selected.theater.name : `All ${nearby.data.length} nearby theaters`}
              sub={selected ? sub(selected) : 'Films and groups at any of them'} on onPress={() => setOpen(true)}
              right={<Text style={s.link}>Change</Text>} />
          </View>
        ) : (
          <View style={s.list} accessibilityLabel="Theaters near you">
            <Row label={`All ${nearby.data.length} nearby theaters`} sub="Films and groups at any of them"
              on={!place.theaterId} onPress={() => pick(null)} />
            {nearby.data.map((n) => (
              <Row key={n.theater.id} label={n.theater.name} sub={sub(n)} on={n.theater.id === place.theaterId}
                onPress={() => pick(n.theater.id)} />
            ))}
          </View>
        )}
    </View>
  );
}

const sub = (n: NearbyTheater) => `${n.theater.neighborhood || [n.theater.city, n.theater.state].filter(Boolean).join(', ')} · ${miles(n.miles)}`;

function Row({ label, sub: subText, on, onPress, right }: { label: string; sub: string; on: boolean; onPress: () => void; right?: React.ReactNode }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${label}, ${subText}`}
      onPress={onPress} style={({ pressed }) => [s.row, pressed && { opacity: 0.7 }]}>
      <View style={{ flex: 1 }}>
        <Text style={[s.name, on && !right && s.nameOn]} numberOfLines={1}>{label}</Text>
        <Text style={s.sub} numberOfLines={1}>{subText}</Text>
      </View>
      {right ?? (on ? <Check size={16} color={color.acc} /> : null)}
    </Pressable>
  );
}

const s = StyleSheet.create({
  wrap: { marginTop: 14 },
  zipRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  zipInput: {
    flex: 1, backgroundColor: color.field, borderWidth: 1, borderColor: color.line, borderRadius: 12, paddingHorizontal: 14,
    minHeight: 44, fontSize: 17, color: color.ink, fontFamily: font.semibold, letterSpacing: 2,
  },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  head: { color: color.mute, fontFamily: font.semibold, fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.6 },
  hint: { color: color.mute, fontFamily: font.regular, fontSize: 13, marginTop: 6 },
  link: { color: color.acc, fontFamily: font.semibold, fontSize: 14 },
  list: { marginTop: 10, borderWidth: 1, borderColor: color.line, borderRadius: 14, overflow: 'hidden' },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, paddingHorizontal: 14, minHeight: 56,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.line, backgroundColor: color.card,
  },
  name: { color: color.ink, fontFamily: font.semibold, fontSize: 15 },
  nameOn: { color: color.acc },
  sub: { color: color.mute, fontFamily: font.regular, fontSize: 13, marginTop: 2 },
});
