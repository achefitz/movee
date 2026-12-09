import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { color, font } from '../lib/theme';
import { whenLabel } from '../lib/time';
import { approvedMembers, displayName, type Group } from '../lib/types';
import { AvatarStack } from './people';
import { Bar, Tags, Verified } from './ui';

/**
 * The prototype's group card. With `showMovie` it leads with the film and showtime (home, My Groups);
 * without, it leads with the host (inside a showtime, where the film is already known).
 */
export function GroupCard({ group, showMovie }: { group: Group; showMovie?: boolean }) {
  const going = approvedMembers(group);
  const host = going.find((m) => m.person.id === group.hostId)?.person;
  const n = going.length;
  const title = showMovie ? group.showtime.movie.title : `${host ? displayName(host) : 'Host'}’s group`;
  const sub = showMovie
    ? `${group.showtime.theater.name} · ${whenLabel(group.showtime.startsAt)}`
    : `Hosted · ${group.joinMode === 'open' ? 'Open to join' : 'Approval to join'}`;
  const status = group.myStatus === 'pending' ? ' · Request sent' : group.visibility === 'private' ? ' · Private' : '';

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${sub}, ${n} of ${group.capacity} going`}
      onPress={() => router.push(`/group/${group.id}`)}
      style={({ pressed }) => [s.card, pressed && { opacity: 0.85 }]}>
      <View style={s.top}>
        <View style={{ flexShrink: 1 }}>
          <Text style={s.title}>{title}</Text>
          <Text style={s.meta}>{sub}</Text>
        </View>
        <AvatarStack people={going.map((m) => m.person)} />
      </View>
      <Bar value={n / group.capacity} />
      <View style={s.line}>
        <Text style={s.meta}>{n} of {group.capacity} going{n >= group.capacity ? ' · Full' : ''}{status} · </Text>
        <Verified label="All verified" />
      </View>
      <Tags tags={group.tags} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: color.card, borderWidth: 1, borderColor: color.line, borderRadius: 14, padding: 14, marginBottom: 10 },
  top: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' },
  title: { color: color.ink, fontFamily: font.bold, fontSize: 16 },
  meta: { color: color.mute, fontFamily: font.regular, fontSize: 13, lineHeight: 18 },
  line: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
});
