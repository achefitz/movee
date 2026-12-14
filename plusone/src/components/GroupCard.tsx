import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { color, font } from '../lib/theme';
import { showTime, whenLabel } from '../lib/time';
import { approvedMembers, displayName, type Group } from '../lib/types';
import { AvatarStack } from './people';
import { Bar } from './ui';

/**
 * The prototype's group card. With `showMovie` it leads with the film and showtime (home, My Groups);
 * with `showTime` it leads with time and theater (a film's page, where the film is known);
 * otherwise with the host (inside a showtime, where film, theater and time are all known).
 */
export function GroupCard({ group, showMovie, showTime: byTime }: { group: Group; showMovie?: boolean; showTime?: boolean }) {
  const going = approvedMembers(group);
  const host = going.find((m) => m.person.id === group.hostId)?.person;
  const n = going.length;
  const hostLine = `${host ? `${displayName(host)}’s group` : 'Hosted'} · ${group.joinMode === 'open' ? 'Open to join' : 'Approval to join'}`;
  const title = showMovie ? group.showtime.movie.title
    : byTime ? `${showTime(group.showtime.startsAt, group.showtime.theater.tz)} · ${group.showtime.theater.name}`
    : `${host ? displayName(host) : 'Host'}’s group`;
  const sub = showMovie ? `${group.showtime.theater.name} · ${whenLabel(group.showtime.startsAt, undefined, group.showtime.theater.tz)}`
    : byTime ? hostLine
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
        <Text style={s.meta}>{n} of {group.capacity} going{n >= group.capacity ? ' · Full' : ''}{status}</Text>
      </View>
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
