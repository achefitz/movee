import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Colors from '../constants/colors';

export type Thumbs = 'up' | 'meh' | 'down';

/** Someone's rating of a title: 1–5 stars when they gave stars, otherwise their thumb. */
export function RatingBadge({ stars, rating, size = 12 }: { stars?: number | null; rating?: Thumbs | null; size?: number }) {
  if (stars) {
    return (
      <View style={styles.row} accessibilityLabel={`${stars} out of 5 stars`}>
        {[1, 2, 3, 4, 5].map(n => (
          <Ionicons key={n} name={n <= stars ? 'star' : 'star-outline'} size={size} color={n <= stars ? Colors.accent : Colors.textMuted} />
        ))}
      </View>
    );
  }
  if (!rating) return null;
  const t = {
    up: { icon: 'thumbs-up' as const, color: '#2ECC71', label: 'Liked it', rotate: false },
    meh: { icon: 'thumbs-up' as const, color: '#F5C518', label: 'It was OK', rotate: true },
    down: { icon: 'thumbs-down' as const, color: '#E74C3C', label: 'Not great', rotate: false },
  }[rating];
  return (
    <View style={styles.row} accessibilityLabel={t.label}>
      <Ionicons name={t.icon} size={size + 1} color={t.color} style={t.rotate ? { transform: [{ rotate: '90deg' }] } : undefined} />
      <Text style={[styles.label, { color: t.color, fontSize: size }]}>{t.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  label: { fontWeight: '700', marginLeft: 3 },
});
