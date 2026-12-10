import { useId, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { color, font } from '../lib/theme';
import type { Movie } from '../lib/types';

/** 160° two-stop gradient with the soft light at the bottom, as on the prototype's posters. */
export function Gradient({ from, to, glow = true }: { from: string; to: string; glow?: boolean }) {
  const id = useId().replace(/:/g, '');
  return (
    <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 100 100">
      <Defs>
        <LinearGradient id={`l${id}`} x1="0.33" y1="0" x2="0.67" y2="1">
          <Stop offset="0" stopColor={from} />
          <Stop offset="1" stopColor={to} />
        </LinearGradient>
        <RadialGradient id={`r${id}`} cx="0.5" cy="1.05" rx="0.7" ry="0.32">
          <Stop offset="0" stopColor="#fff" stopOpacity={0.18} />
          <Stop offset="1" stopColor="#fff" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width="100" height="100" fill={`url(#l${id})`} />
      {glow && <Rect width="100" height="100" fill={`url(#r${id})`} />}
    </Svg>
  );
}

/** Fades a backdrop into the page so the title on top stays readable. */
function Scrim() {
  const id = useId().replace(/:/g, '');
  return (
    <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 100 100">
      <Defs>
        <LinearGradient id={`s${id}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0.2" stopColor={color.bg} stopOpacity={0} />
          <Stop offset="1" stopColor={color.bg} stopOpacity={0.95} />
        </LinearGradient>
      </Defs>
      <Rect width="100" height="100" fill={`url(#s${id})`} />
    </Svg>
  );
}

/** Poster image if the provider gave one, otherwise the title on the film's gradient. */
export function PosterArt({ movie, style, titleSize = 15 }: { movie: Movie; style?: StyleProp<ViewStyle>; titleSize?: number }) {
  return (
    <View style={[s.art, style]}>
      <Gradient from={movie.colorA} to={movie.colorB} />
      {movie.posterUrl
        ? <Image source={{ uri: movie.posterUrl }} style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors />
        : <Text style={[s.artTitle, { fontSize: titleSize, lineHeight: titleSize * 1.05 }]}>{movie.title}</Text>}
    </View>
  );
}

export function PosterTile({ movie, badge, onPress, width = 118 }: { movie: Movie; badge?: string; onPress?: () => void; width?: number }) {
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={movie.title}
      onPress={onPress} style={{ width }}>
      <View>
        <PosterArt movie={movie} titleSize={width < 100 ? 12 : 15} />
        {badge && <Text style={s.badge}>{badge}</Text>}
      </View>
      {width >= 100 && (
        <>
          <Text style={s.pt} numberOfLines={1}>{movie.title}</Text>
          <Text style={s.pm}>{[movie.genre, movie.rating].filter(Boolean).join(' · ')}</Text>
        </>
      )}
    </Pressable>
  );
}

export function Hero({ movie, children }: { movie: Movie; children?: ReactNode }) {
  return (
    <View style={s.hero}>
      <Gradient from={movie.colorA} to={movie.colorB} glow={false} />
      {movie.backdropUrl && (
        <>
          <Image source={{ uri: movie.backdropUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors />
          <Scrim />
        </>
      )}
      <Text style={s.heroTitle} accessibilityRole="header">{movie.title}</Text>
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  art: { aspectRatio: 2 / 3, borderRadius: 10, padding: 10, justifyContent: 'flex-end', overflow: 'hidden' },
  artTitle: { color: color.ink, fontFamily: font.heavy },
  badge: {
    position: 'absolute', top: 8, left: 8, backgroundColor: color.acc, color: color.accInk, fontFamily: font.bold,
    fontSize: 11, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 99, overflow: 'hidden',
  },
  pt: { color: color.ink, fontFamily: font.semibold, fontSize: 13, marginTop: 6 },
  pm: { color: color.mute, fontFamily: font.regular, fontSize: 12 },
  hero: { height: 210, marginHorizontal: -16, padding: 16, justifyContent: 'flex-end', overflow: 'hidden' },
  heroTitle: { color: color.ink, fontFamily: font.heavy, fontSize: 30, lineHeight: 32, letterSpacing: -0.6 },
});
