import { type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { color, font } from '../lib/theme';
import { displayName, type Person } from '../lib/types';

const initials = (p: Person) => (p.firstName.slice(0, 1) + (p.lastInitial ?? p.firstName.slice(1, 2))).toUpperCase();

export function Avatar({ person, size = 28, ring = color.card }: { person: Person; size?: number; ring?: string }) {
  return (
    <View style={[s.av, { width: size, height: size, borderRadius: size / 2, backgroundColor: person.avatarColor, borderColor: ring }]}>
      <Text style={[s.avText, { fontSize: Math.round(size * 0.38) }]}>{initials(person)}</Text>
    </View>
  );
}

export function AvatarStack({ people, max = 5 }: { people: Person[]; max?: number }) {
  return (
    <View style={{ flexDirection: 'row' }} accessibilityLabel={`${people.length} people`}>
      {people.slice(0, max).map((p, i) => <View key={p.id} style={{ marginLeft: i ? -8 : 0 }}><Avatar person={p} /></View>)}
    </View>
  );
}

/** A person row: avatar, name, movies seen, and something on the right (seat, button…). */
export function PersonRow({ person, tag, right }: { person: Person; tag?: string; right?: ReactNode }) {
  return (
    <View style={s.row}>
      <View style={s.left}>
        <Avatar person={person} />
        <View style={{ flexShrink: 1 }}>
          <Text style={s.name} numberOfLines={1}>
            {displayName(person)}{tag ? <Text style={s.tag}> · {tag}</Text> : null}
          </Text>
          {(person.username || person.moviesSeen > 0) && (
            <Text style={s.tag} numberOfLines={1}>
              {[person.username && `@${person.username}`, person.moviesSeen > 0 && `${person.moviesSeen} movies with PlusOne`].filter(Boolean).join(' · ')}
            </Text>
          )}
        </View>
      </View>
      {right}
    </View>
  );
}

const s = StyleSheet.create({
  av: { alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  avText: { color: '#111', fontFamily: font.bold },
  row: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10,
    paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: color.line,
  },
  left: { flexDirection: 'row', gap: 10, alignItems: 'center', flexShrink: 1 },
  name: { color: color.ink, fontFamily: font.semibold, fontSize: 16 },
  tag: { color: color.mute, fontFamily: font.regular, fontSize: 13 },
});
