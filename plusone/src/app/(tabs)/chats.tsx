import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Avatar } from '../../components/people';
import { Screen } from '../../components/Screen';
import { Sheet } from '../../components/Sheet';
import { Compose } from '../../components/icons';
import { MovieSearchBox } from '../../components/MovieSearch';
import { Button, Loading, Sub } from '../../components/ui';
import { useChats, useFriends } from '../../data/hooks';
import { useSignedInAction } from '../../lib/authGate';
import { color, font } from '../../lib/theme';
import { chatTime } from '../../lib/time';
import { displayName, type ChatThread, type Person } from '../../lib/types';

/** One-on-one chats with friends. Group chats live on each group's page. */
export default function ChatsScreen() {
  const q = useChats();
  const friends = useFriends();
  const gate = useSignedInAction();
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState('');
  const myFriends = (friends.data ?? []).filter((f) => f.state === 'friends').map((f) => f.person)
    .sort((a, b) => a.firstName.localeCompare(b.firstName));
  const threads = q.data ?? [];
  // Search: name, @username or what was said. Friends you haven't messaged yet show under the chats.
  const needle = query.trim().toLowerCase().replace(/^@/, '');
  const matches = (p: Person) => displayName(p).toLowerCase().includes(needle) || !!p.username?.includes(needle);
  const shown = needle ? threads.filter((t) => matches(t.person) || t.last.body.toLowerCase().includes(needle)) : threads;
  const others = needle ? myFriends.filter((p) => matches(p) && !threads.some((t) => t.id === p.id)) : [];

  return (
    <Screen tabs>
      <View style={s.head}>
        <View style={s.side} />
        <Text style={s.title} accessibilityRole="header">Chats</Text>
        <View style={[s.side, { alignItems: 'flex-end' }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="New message" hitSlop={10}
            onPress={() => gate(() => setPicking(true))} style={({ pressed }) => [s.compose, pressed && { opacity: 0.6 }]}>
            <Compose />
          </Pressable>
        </View>
      </View>
      {threads.length > 0 && <MovieSearchBox value={query} onChange={setQuery} placeholder="Search chats" />}

      <View style={{ marginTop: 8 }}>
        {q.isPending ? <Loading />
          : shown.length ? shown.map((t) => <ThreadRow key={t.id} thread={t} />)
          : needle ? (others.length ? null : <Sub style={{ textAlign: 'center', marginTop: 24 }}>No chats match “{query.trim()}”.</Sub>)
          : (
            <View style={s.empty}>
              <Text style={s.emptyTitle}>No chats yet</Text>
              <Sub style={{ textAlign: 'center' }}>Message a friend to plan your next movie. Group chats are on each group’s page.</Sub>
            </View>
          )}
        {others.map((p) => (
          <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={`Message ${displayName(p)}`}
            onPress={() => router.push(`/chat/dm/${p.id}`)} style={({ pressed }) => [s.row, pressed && { opacity: 0.8 }]}>
            <Avatar person={p} size={46} />
            <View style={{ flex: 1 }}>
              <Text style={s.name}>{displayName(p)}</Text>
              <Text style={s.preview}>Start a chat</Text>
            </View>
          </Pressable>
        ))}
      </View>

      <Sheet visible={picking} onClose={() => setPicking(false)} title="New message">
        {myFriends.length ? (
          <ScrollView style={{ maxHeight: 360 }}>
            {myFriends.map((p) => (
              <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={`Message ${displayName(p)}`}
                onPress={() => { setPicking(false); router.push(`/chat/dm/${p.id}`); }}
                style={({ pressed }) => [s.pick, pressed && { backgroundColor: color.tag }]}>
                <Avatar person={p} size={36} />
                <View style={{ flex: 1 }}>
                  <Text style={s.name}>{displayName(p)}</Text>
                  {p.username && <Text style={s.preview}>@{p.username}</Text>}
                </View>
              </Pressable>
            ))}
          </ScrollView>
        ) : (
          <View style={{ padding: 14, gap: 10 }}>
            <Sub>Add friends to message them.</Sub>
            <Button label="Add friends" onPress={() => { setPicking(false); router.push('/friends/add'); }} />
          </View>
        )}
      </Sheet>
    </Screen>
  );
}

function ThreadRow({ thread: t }: { thread: ChatThread }) {
  const title = displayName(t.person);
  const preview = `${t.last.mine ? 'You: ' : ''}${t.last.body}`;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}${t.unread ? ', unread' : ''}: ${preview}`}
      onPress={() => router.push(`/chat/dm/${t.id}`)}
      style={({ pressed }) => [s.row, pressed && { opacity: 0.8 }]}>
      <Avatar person={t.person} size={46} />
      <View style={{ flex: 1, flexShrink: 1 }}>
        <View style={s.top}>
          <Text style={[s.name, { flex: 1 }]} numberOfLines={1}>{title}</Text>
          <Text style={[s.time, t.unread && { color: color.acc }]}>{chatTime(t.last.createdAt)}</Text>
        </View>
        <View style={s.top}>
          <Text style={[s.preview, { flex: 1 }, t.unread && s.previewUnread]} numberOfLines={1}>{preview}</Text>
          {t.unread && <View style={s.dot} />}
        </View>
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', minHeight: 44, marginTop: 4 },
  side: { width: 44 },
  title: { flex: 1, textAlign: 'center', color: color.ink, fontFamily: font.bold, fontSize: 17 },
  compose: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: color.line },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 12 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { color: color.ink, fontFamily: font.semibold, fontSize: 16 },
  time: { color: color.mute, fontFamily: font.regular, fontSize: 12 },
  preview: { color: color.mute, fontFamily: font.regular, fontSize: 14, lineHeight: 20 },
  previewUnread: { color: color.ink, fontFamily: font.medium },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: color.acc },
  empty: { backgroundColor: color.card, borderWidth: 1, borderColor: color.line, borderRadius: 14, padding: 18, alignItems: 'center', gap: 4, marginTop: 8 },
  emptyTitle: { color: color.ink, fontFamily: font.bold, fontSize: 16 },
});
