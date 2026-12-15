import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { PosterArt } from './art';
import { color, font, noOutline } from '../lib/theme';
import type { Movie } from '../lib/types';

/** Lower case, no accents or punctuation: "Amélie!" and "amelie" match. */
const norm = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Films whose title (or genre) has every word typed, ones playing near you first, then title matches before genre ones. */
export function searchMovies(movies: Movie[], query: string, playing: Set<string>) {
  const words = norm(query).split(' ').filter(Boolean);
  if (!words.length) return [];
  const score = (m: Movie) => {
    const t = norm(m.title);
    const g = norm(m.genre ?? '');
    if (!words.every((w) => t.includes(w) || g.includes(w))) return -1;
    const inTitle = words.every((w) => t.includes(w));
    return (playing.has(m.id) ? 4 : 0) + (inTitle ? 2 : 0) + (t.startsWith(words[0]) ? 1 : 0);
  };
  return movies.map((m) => ({ m, sc: score(m) })).filter((x) => x.sc >= 0)
    .sort((a, b) => b.sc - a.sc || a.m.title.localeCompare(b.m.title)).map((x) => x.m);
}

export function MovieSearchBox({ value, onChange, placeholder = 'Search movies' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <View style={s.box}>
      <Text style={s.icon}>⌕</Text>
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={color.mute}
        style={s.input} accessibilityLabel={placeholder} autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing" />
      {!!value && (
        <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={10} onPress={() => onChange('')}>
          <Text style={s.clear}>✕</Text>
        </Pressable>
      )}
    </View>
  );
}

/** Vertical results: small poster, title, genre · rating, and whether it's playing at your theater(s). */
export function MovieResults({ movies, playing, where }: { movies: Movie[]; playing: Set<string>; where: string }) {
  return (
    <View style={{ gap: 2 }}>
      {movies.map((m) => (
        <Pressable key={m.id} accessibilityRole="button" accessibilityLabel={m.title} onPress={() => router.push(`/movie/${m.id}`)}
          style={({ pressed }) => [s.row, pressed && { opacity: 0.7 }]}>
          <PosterArt movie={m} style={s.poster} titleSize={9} />
          <View style={{ flex: 1 }}>
            <Text style={s.title} numberOfLines={1}>{m.title}</Text>
            <Text style={s.meta} numberOfLines={1}>{[m.genre, m.rating].filter(Boolean).join(' · ')}</Text>
            <Text style={[s.meta, playing.has(m.id) && { color: color.ok }]} numberOfLines={1}>
              {playing.has(m.id) ? `Playing ${where}` : `Not listed ${where}`}
            </Text>
          </View>
          <Text style={s.chev}>›</Text>
        </Pressable>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  box: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, backgroundColor: color.field, borderWidth: 1,
    borderColor: color.line, borderRadius: 12, paddingHorizontal: 12, minHeight: 44,
  },
  icon: { color: color.mute, fontSize: 18 },
  input: { flex: 1, minHeight: 42, fontSize: 16, color: color.ink, fontFamily: font.regular, ...noOutline },
  clear: { color: color.mute, fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  poster: { width: 44, borderRadius: 6, padding: 4 },
  title: { color: color.ink, fontFamily: font.semibold, fontSize: 15 },
  meta: { color: color.mute, fontFamily: font.regular, fontSize: 13, marginTop: 1 },
  chev: { color: color.mute, fontSize: 22 },
});
