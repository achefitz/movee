import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Colors from '../constants/colors';
import { apiFetch } from '../services/api';
import type { MediaItem } from '../services/tmdb';
import { RatingBadge, type Thumbs } from './RatingBadge';

type FriendRating = { username: string; status: 'watched' | 'saved'; rating: Thumbs | null; stars: number | null };

/** In a title's details: how the people you follow rated it, or that it's on their Watchlist. */
export function FriendRatings({ item, onOpenProfile }: { item: MediaItem; onOpenProfile: (username: string) => void }) {
  const [rows, setRows] = useState<FriendRating[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    setRows(null);
    apiFetch<{ ratings: FriendRating[] }>(`/api/follows/ratings?key=${item.type}:${item.id}`)
      .then(r => { if (!cancelled) setRows(r.ratings); })
      .catch(() => { if (!cancelled) setRows([]); });
    return () => { cancelled = true; };
  }, [item.type, item.id]);

  if (!rows?.length) return null;
  return (
    <View style={styles.wrap}>
      <Text style={styles.heading}>Friends</Text>
      {rows.map(r => (
        <TouchableOpacity
          key={r.username}
          style={styles.row}
          onPress={() => onOpenProfile(r.username)}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={`View ${r.username}'s profile`}
        >
          <View style={styles.avatar}><Text style={styles.avatarText}>{r.username[1]?.toUpperCase() ?? '?'}</Text></View>
          <Text style={styles.name} numberOfLines={1}>{r.username}</Text>
          {r.status === 'saved'
            ? <Text style={styles.saved}>Wants to watch</Text>
            : r.stars || r.rating
              ? <RatingBadge stars={r.stars} rating={r.rating} size={13} />
              : <Text style={styles.saved}>Watched</Text>}
        </TouchableOpacity>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4, marginTop: 18 },
  heading: { color: Colors.textMuted, fontSize: 12, fontWeight: '800', letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  avatar: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.bgElevated, borderWidth: 1, borderColor: Colors.accent },
  avatarText: { color: Colors.accent, fontSize: 12, fontWeight: '800' },
  name: { flex: 1, color: Colors.textPrimary, fontSize: 14, fontWeight: '600' },
  saved: { color: Colors.textMuted, fontSize: 12, fontWeight: '600' },
});
