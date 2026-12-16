import { Pressable } from 'react-native';
import { Star } from './icons';
import { backend } from '../data';
import { color } from '../lib/theme';
import { toggleStar, useStarred } from '../lib/theaterPref';
import type { Theater } from '../lib/types';

/**
 * Star or unstar a theater you like (kept on this device; starred theaters are listed first).
 * Starring also counts as picking it, so its showtimes get fetched if nobody has asked for them yet.
 */
export function StarButton({ theater, size = 20 }: { theater: Theater; size?: number }) {
  const on = useStarred().some((t) => t.id === theater.id);
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }}
      accessibilityLabel={on ? `Unstar ${theater.name}` : `Star ${theater.name}`} hitSlop={10}
      onPress={() => { toggleStar(theater); if (!on) backend.noteTheaterPick(theater.id).catch(() => {}); }} style={({ pressed }) => [{ padding: 6 }, pressed && { opacity: 0.6 }]}>
      <Star size={size} filled={on} color={on ? color.acc : color.mute} />
    </Pressable>
  );
}
