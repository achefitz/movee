import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { Check } from './icons';
import { StarButton } from './StarButton';
import { useToast } from './Toast';
import { Button, ErrorView, Loading } from './ui';
import { backend, friendlyError } from '../data';
import { qk, useMyTheaters, type MyTheater } from '../data/hooks';
import { color, font } from '../lib/theme';
import { CHAINS } from '../lib/chains';
import { setChains, setTheaterPref, setZip, usePlace } from '../lib/theaterPref';
import type { Chain } from '../lib/types';

const miles = (m: number) => `${m < 10 ? m.toFixed(1) : Math.round(m)} mi`;

const ROW_H = 44;
const VISIBLE_ROWS = 4.5; // the half row shows there's more to scroll

/**
 * One row showing your theater (or "All nearby"). Tap it to open your ZIP, the chains you want
 * (All · AMC · Regal · Cinemark · Alamo; kept on the device) and the 10 nearest of them, starred ones
 * (☆ on each row) first, in a short list you scroll inside. Picking a theater closes it again.
 * `onPicked(started)` says whether the server began fetching that theater's showtimes for the first time.
 */
export function TheaterPicker({ onPicked }: { onPicked?: (theaterId: string | null, started: boolean) => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const place = usePlace();
  const nearby = useMyTheaters();
  const [editingZip, setEditingZip] = useState(false);
  const [zipText, setZipText] = useState('');
  const [checking, setChecking] = useState(false);
  const list = useRef<ScrollViewInstance>(null);
  const [open, setOpen] = useState(false);

  const askZip = !place.zip || editingZip;
  // Keep the chosen theater in view (it can be below the fold).
  const idx = nearby.data?.findIndex((n) => n.theater.id === place.theaterId) ?? -1;
  useEffect(() => {
    if (idx >= 0) list.current?.scrollTo({ y: Math.max(0, (idx + 1 - 1.5) * ROW_H), animated: false });
  }, [idx, nearby.data, open]);

  const submitZip = async () => {
    const zip = zipText.trim();
    if (!/^\d{5}$/.test(zip)) return toast('Enter a 5-digit ZIP code');
    setChecking(true);
    try {
      await qc.fetchQuery({ queryKey: qk.nearby(zip, place.chains), queryFn: () => backend.nearbyTheaters(zip, 10, place.chains), staleTime: 24 * 3_600_000 });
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
    setOpen(false);
    if (!id) return onPicked?.(null, false);
    backend.noteTheaterPick(id).then((started) => onPicked?.(id, started)).catch(() => onPicked?.(id, false));
  };

  const chosen = nearby.data?.find((n) => n.theater.id === place.theaterId) ?? null;
  const where = place.zip ? `near ${place.zip}` : 'in Manhattan';
  const picked = place.chains ? CHAINS.filter((c) => place.chains!.includes(c.id)) : [];
  const title = chosen ? chosen.theater.name : `${picked.length === 1 ? `${picked[0].name} theaters` : 'Theaters'} near me`;
  const chainText = picked.length ? picked.map((c) => c.name.split(' ')[0]).join(', ') : 'Every chain';
  const detail = chosen ? `${chosen.miles !== null ? `${miles(chosen.miles)} · ` : ''}${chosen.starred ? 'Starred' : where}`
    : place.zip ? `${picked.length > 1 ? `${chainText} · ` : ''}${nearby.data?.length ?? 10} theaters ${where}` : 'Tap to enter your ZIP';

  // All, or any mix of chains. From All, tapping a chain shows just that one; tapping more adds them;
  // tapping the last one off goes back to All.
  const toggleChain = (c: Chain | null) => {
    const cur = place.chains ?? [];
    const next = c === null ? null : cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c];
    setChains(next, chosen?.theater.chain);
  };

  return (
    <View style={s.wrap}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`Theater: ${title}`}
        onPress={() => setOpen((o) => !o)} style={({ pressed }) => [s.head, open && s.headOpen, pressed && { opacity: 0.8 }]}>
        <View style={{ flex: 1 }}>
          <Text style={s.title} numberOfLines={1}>{title}</Text>
          <Text style={s.detail} numberOfLines={1}>{detail}</Text>
        </View>
        <Text style={s.chev}>{open ? '▴' : '▾'}</Text>
      </Pressable>

      {open && (
        <View style={s.panel}>
          {askZip ? (
            <View style={s.zipRow}>
              <TextInput value={zipText} onChangeText={(v) => setZipText(v.replace(/\D/g, '').slice(0, 5))} inputMode="numeric"
                autoComplete="postal-code" textContentType="postalCode" maxLength={5} placeholder="Your ZIP code"
                placeholderTextColor={color.mute} style={s.zipInput} accessibilityLabel="ZIP code" onSubmitEditing={submitZip}
                returnKeyType="search" autoFocus={editingZip} />
              <Button compact label="Find theaters" loading={checking} onPress={submitZip} disabled={zipText.length !== 5} />
              {editingZip && <Button compact variant="ghost" label="Cancel" onPress={() => setEditingZip(false)} />}
            </View>
          ) : (
            <View style={s.zipHead}>
              <Text style={s.zipLabel}>Near {place.zip}</Text>
              <Pressable accessibilityRole="button" onPress={() => { setZipText(''); setEditingZip(true); }} hitSlop={8}>
                <Text style={s.link}>Change ZIP</Text>
              </Pressable>
            </View>
          )}

          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.chips} contentContainerStyle={s.chipsRow}
            accessibilityLabel="Theater chains">
            <Chip label="All" on={!place.chains} onPress={() => toggleChain(null)} />
            {CHAINS.map((c) => (
              <Chip key={c.id} label={c.id === 'alamo' ? 'Alamo' : c.name} on={!!place.chains?.includes(c.id)} onPress={() => toggleChain(c.id)} />
            ))}
          </ScrollView>

          {nearby.isPending ? <Loading />
            : nearby.isError || !nearby.data ? <ErrorView message="Couldn’t load theaters." onRetry={() => nearby.refetch()} />
            : (
              <ScrollView ref={list} style={[s.list, nearby.isFetching && { opacity: 0.6 }]} nestedScrollEnabled showsVerticalScrollIndicator
                accessibilityLabel="Theaters near you">
                <Row label={`All ${nearby.data.length} nearby`} sub="any of them" on={!place.theaterId} onPress={() => pick(null)} />
                {nearby.data.map((n) => (
                  <Row key={n.theater.id} label={n.theater.name} sub={sub(n)} right={n.miles !== null ? miles(n.miles) : undefined}
                    on={n.theater.id === place.theaterId} onPress={() => pick(n.theater.id)} star={<StarButton theater={n.theater} size={18} />} />
                ))}
              </ScrollView>
            )}
        </View>
      )}
    </View>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${label} theaters`} onPress={onPress}
      hitSlop={4} style={({ pressed }) => [s.chip, on && s.chipOn, pressed && { opacity: 0.7 }]}>
      <Text style={[s.chipText, on && s.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

const sub = (n: MyTheater) => [n.theater.neighborhood || [n.theater.city, n.theater.state].filter(Boolean).join(', '), n.miles !== null && miles(n.miles), n.starred && 'starred']
  .filter(Boolean).join(' · ');

function Row({ label, sub: subText, right, on, onPress, star }: {
  label: string; sub: string; right?: string; on: boolean; onPress: () => void; star?: ReactNode;
}) {
  return (
    <View style={[s.row, on && s.rowOn]}>
      <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${label}, ${subText}`}
        onPress={onPress} style={({ pressed }) => [s.rowMain, pressed && { opacity: 0.7 }]}>
        {on ? <Check size={14} color={color.acc} /> : <View style={{ width: 14 }} />}
        <Text style={[s.name, on && s.nameOn]} numberOfLines={1}>{label}</Text>
        {right && <Text style={s.miles}>{right}</Text>}
      </Pressable>
      {star ?? <View style={{ width: 30 }} />}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { marginTop: 14 },
  zipRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  zipInput: {
    flex: 1, backgroundColor: color.field, borderWidth: 1, borderColor: color.line, borderRadius: 12, paddingHorizontal: 14,
    minHeight: 44, fontSize: 17, color: color.ink, fontFamily: font.semibold, letterSpacing: 2,
  },
  head: {
    flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: color.line, borderRadius: 12,
    backgroundColor: color.card, paddingHorizontal: 14, paddingVertical: 8, minHeight: 50,
  },
  headOpen: { borderColor: color.mute },
  title: { color: color.ink, fontFamily: font.semibold, fontSize: 15 },
  detail: { color: color.mute, fontFamily: font.regular, fontSize: 12, marginTop: 1 },
  chev: { color: color.mute, fontSize: 14 },
  panel: { marginTop: 8 },
  zipHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2 },
  zipLabel: { color: color.mute, fontFamily: font.semibold, fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.6 },
  chips: { marginTop: 10, marginHorizontal: -2 },
  chipsRow: { gap: 8, paddingHorizontal: 2 },
  chip: { borderWidth: 1, borderColor: color.line, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7, backgroundColor: color.card },
  chipOn: { backgroundColor: color.ink, borderColor: color.ink },
  chipText: { color: color.ink, fontFamily: font.semibold, fontSize: 13 },
  chipTextOn: { color: color.bg },
  link: { color: color.acc, fontFamily: font.semibold, fontSize: 14 },
  list: {
    marginTop: 8, maxHeight: ROW_H * VISIBLE_ROWS, borderWidth: 1, borderColor: color.line, borderRadius: 12, backgroundColor: color.card,
  },
  row: {
    flexDirection: 'row', alignItems: 'center', paddingLeft: 12, paddingRight: 4, height: ROW_H,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.line,
  },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, height: '100%' },
  rowOn: { backgroundColor: color.field },
  name: { flex: 1, color: color.ink, fontFamily: font.semibold, fontSize: 14 },
  nameOn: { color: color.acc },
  miles: { color: color.mute, fontFamily: font.regular, fontSize: 13 },
});
