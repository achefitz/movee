import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance } from 'react-native';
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

const ROW_H = 44;
const VISIBLE_ROWS = 4.5; // the half row shows there's more to scroll

/**
 * Your ZIP, then the 10 nearest AMC theaters in a short list you scroll inside, one line each.
 * `onPicked(started)` says whether the server began fetching that theater's showtimes for the first time.
 */
export function TheaterPicker({ onPicked }: { onPicked?: (theaterId: string | null, started: boolean) => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const place = usePlace();
  const nearby = useNearbyTheaters();
  const [editingZip, setEditingZip] = useState(false);
  const [zipText, setZipText] = useState('');
  const [checking, setChecking] = useState(false);
  const list = useRef<ScrollViewInstance>(null);

  const askZip = !place.zip || editingZip;
  // Keep the chosen theater in view (it can be below the fold).
  const idx = nearby.data?.findIndex((n) => n.theater.id === place.theaterId) ?? -1;
  useEffect(() => {
    if (idx >= 0) list.current?.scrollTo({ y: Math.max(0, (idx + 1 - 1.5) * ROW_H), animated: false });
  }, [idx, nearby.data]);

  const submitZip = async () => {
    const zip = zipText.trim();
    if (!/^\d{5}$/.test(zip)) return toast('Enter a 5-digit ZIP code');
    setChecking(true);
    try {
      await qc.fetchQuery({ queryKey: qk.nearby(zip), queryFn: () => backend.nearbyTheaters(zip), staleTime: 24 * 3_600_000 });
      setZip(zip);
      setEditingZip(false);
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setChecking(false);
    }
  };

  const pick = (id: string | null) => {
    setTheaterPref(id);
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
        : (
          <ScrollView ref={list} style={s.list} nestedScrollEnabled showsVerticalScrollIndicator
            accessibilityLabel="Theaters near you">
            <Row label={`All ${nearby.data.length} nearby`} sub="any of them" on={!place.theaterId} onPress={() => pick(null)} />
            {nearby.data.map((n) => (
              <Row key={n.theater.id} label={n.theater.name} sub={sub(n)} right={miles(n.miles)}
                on={n.theater.id === place.theaterId} onPress={() => pick(n.theater.id)} />
            ))}
          </ScrollView>
        )}
    </View>
  );
}

const sub = (n: NearbyTheater) => `${n.theater.neighborhood || [n.theater.city, n.theater.state].filter(Boolean).join(', ')} · ${miles(n.miles)}`;

function Row({ label, sub: subText, right, on, onPress }: { label: string; sub: string; right?: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${label}, ${subText}`}
      onPress={onPress} style={({ pressed }) => [s.row, on && s.rowOn, pressed && { opacity: 0.7 }]}>
      {on ? <Check size={14} color={color.acc} /> : <View style={{ width: 14 }} />}
      <Text style={[s.name, on && s.nameOn]} numberOfLines={1}>{label}</Text>
      {right && <Text style={s.miles}>{right}</Text>}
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
  list: {
    marginTop: 8, maxHeight: ROW_H * VISIBLE_ROWS, borderWidth: 1, borderColor: color.line, borderRadius: 12, backgroundColor: color.card,
  },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, height: ROW_H,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.line,
  },
  rowOn: { backgroundColor: color.field },
  name: { flex: 1, color: color.ink, fontFamily: font.semibold, fontSize: 14 },
  nameOn: { color: color.acc },
  miles: { color: color.mute, fontFamily: font.regular, fontSize: 13 },
});
