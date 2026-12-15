import { useState } from 'react';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { PosterTile } from '../../components/art';
import { Avatar } from '../../components/people';
import { Screen } from '../../components/Screen';
import { useQueryClient } from '@tanstack/react-query';
import { Button, H1, H2, Meta, Note, Sub } from '../../components/ui';
import { backend } from '../../data';
import { useMe, useMovies, useMyGroups, usePastGroups } from '../../data/hooks';
import { color, font, space } from '../../lib/theme';
import { displayName, hasAccount } from '../../lib/types';

const COLS = 4;
const GAP = 10;
const TIER = { insider: 'Insider', premiere: 'Premiere', a_list: 'A-List' } as const;

export default function ProfileScreen() {
  const me = useMe().data;
  const groups = useMyGroups().data ?? [];
  const seen = usePastGroups().data ?? [];
  const [showSeen, setShowSeen] = useState(false);
  const [gridW, setGridW] = useState(0);
  const tileW = Math.floor((gridW - GAP * (COLS - 1)) / COLS);
  const movies = useMovies().data ?? [];
  const top = (me?.topMovieIds ?? []).map((id) => movies.find((m) => m.id === id)).filter((m) => !!m);
  const signedIn = hasAccount(me);
  const qc = useQueryClient();
  const signOut = async () => { await backend.signOut(); qc.clear(); };

  return (
    <Screen tabs>
      <H1>Your profile</H1>
      <View style={s.head}>
        {me && signedIn
          ? <Avatar person={me} size={56} ring={color.bg} />
          : <View style={s.blank} />}
        <View>
          <Text style={s.name}>{me && signedIn ? displayName(me) : 'Guest'}</Text>
          <Meta>{signedIn ? [me?.username && `@${me.username}`, me?.email].filter(Boolean).join(' · ') : 'Browse freely. Sign up to join groups.'}</Meta>
        </View>
      </View>

      <View style={s.stats}>
        <Stat value={String(groups.filter((g) => g.myStatus === 'approved').length)} label="Groups" />
        <Stat value={String(seen.length)} label="Movies seen" />
        <Stat value={me?.stubsTier ? TIER[me.stubsTier] : '—'} label="AMC Stubs" />
      </View>

      {!signedIn && (
        <Button label="Create an account or sign in" style={{ marginTop: 16 }} onPress={() => router.push('/signup')} />
      )}

      {signedIn && (
        <>
          {/* Collapsed until you tap it; then a poster grid, newest first. */}
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: showSeen }}
            accessibilityLabel={`Movies seen, ${seen.length}`} accessibilityHint={showSeen ? 'Hides the posters' : 'Shows the posters'}
            onPress={() => setShowSeen((v) => !v)} style={({ pressed }) => [s.seenHead, pressed && { opacity: 0.7 }]}>
            <Text style={s.seenTitle}>Movies seen{seen.length ? ` · ${seen.length}` : ''}</Text>
            <Text style={s.chev}>{showSeen ? '▴' : '▾'}</Text>
          </Pressable>
          {showSeen && (seen.length ? (
            <View style={s.grid} onLayout={(e) => setGridW(e.nativeEvent.layout.width)}>
              {gridW > 0 && seen.map((g) => (
                <View key={g.id} style={{ width: tileW }}>
                  <PosterTile movie={g.showtime.movie} width={tileW} onPress={() => router.push(`/movie/${g.showtime.movie.id}`)} />
                  <Meta numberOfLines={1}>{seenDate(g.showtime.startsAt)}</Meta>
                </View>
              ))}
            </View>
          ) : <Sub>Films you see with a PlusOne group show up here.</Sub>)}
        </>
      )}

      {top.length > 0 && (
        <>
          <H2>Top 4 films</H2>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space.page }}
            contentContainerStyle={{ gap: 12, paddingHorizontal: space.page }}>
            {top.map((m) => <PosterTile key={m.id} movie={m} width={80} onPress={() => router.push(`/movie/${m.id}`)} />)}
          </ScrollView>
        </>
      )}

      <H2>Safety</H2>
      <Sub>Groups meet only inside the theater. Last names and emails stay hidden. You can block, report or leave a group at any time from the group page.</Sub>
      {signedIn && <Button label="Sign out" variant="ghost" style={{ marginTop: 18 }} onPress={signOut} />}
      {/* TMDB's API terms ask for this credit somewhere in the app. */}
      <Pressable accessibilityRole="link" onPress={() => router.push('/privacy')} hitSlop={8} style={{ marginTop: 24 }}>
        <Text style={{ color: color.mute, fontFamily: font.semibold, fontSize: 13, textDecorationLine: 'underline' }}>Privacy policy</Text>
      </Pressable>
      <Note style={{ marginTop: 10 }}>About PlusOne · Film data and posters from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.</Note>
    </Screen>
  );
}

/** "Dec 11", or "Dec 11, 2025" for another year. */
const seenDate = (iso: string) => {
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
};

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={s.stat}>
      <Text style={s.statValue}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  seenHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 22, marginBottom: 10, minHeight: 32 },
  seenTitle: { color: color.ink, fontFamily: font.bold, fontSize: 18 },
  chev: { color: color.mute, fontSize: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  head: { flexDirection: 'row', gap: 12, alignItems: 'center', marginTop: 12 },
  blank: { width: 56, height: 56, borderRadius: 28, backgroundColor: color.tag },
  name: { color: color.ink, fontFamily: font.bold, fontSize: 18 },
  stats: { flexDirection: 'row', gap: 8, marginTop: 14 },
  stat: { flex: 1, backgroundColor: color.card, borderWidth: 1, borderColor: color.line, borderRadius: 12, padding: 10, alignItems: 'center' },
  statValue: { color: color.ink, fontFamily: font.bold, fontSize: 20 },
  statLabel: { color: color.mute, fontFamily: font.regular, fontSize: 12 },
});
