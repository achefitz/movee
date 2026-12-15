import { useRef, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance } from 'react-native';
import { Screen } from './Screen';
import { useToast } from './Toast';
import { Button, Loading, Sub } from './ui';
import { friendlyError } from '../data';
import { color, font, noOutline } from '../lib/theme';
import type { Message } from '../lib/types';

/** Chat bubbles: yours on the right in the accent color, others on the left; system notes centered. */
export function Bubbles({ messages, meId, showAuthors }: { messages: Message[]; meId?: string; showAuthors: boolean }) {
  return (
    <>
      {messages.map((m) => {
        if (m.kind === 'system') return <Text key={m.id} style={s.system}>{m.body}</Text>;
        const mine = m.userId === meId;
        return (
          <View key={m.id} style={[s.msg, mine && s.msgMe]}>
            {showAuthors && !mine && <Text style={s.msgAuthor}>{m.authorName}</Text>}
            <Text style={[s.msgBody, mine && { color: color.accInk }, m.locked && s.locked]}>{m.body}</Text>
          </View>
        );
      })}
    </>
  );
}

/**
 * A full-screen conversation: a header, messages that stay scrolled to the newest, and a composer
 * pinned to the bottom (above the keyboard).
 */
export function ChatView({ header, messages, loading, meId, showAuthors, empty, placeholder, onSend, footer }: {
  header: ReactNode;
  messages: Message[] | undefined;
  loading: boolean;
  meId?: string;
  showAuthors: boolean;
  empty: string;
  placeholder: string;
  onSend: (body: string) => Promise<unknown>;
  /** Shown instead of the composer (e.g. "You can only message friends"). */
  footer?: ReactNode;
}) {
  const toast = useToast();
  const scroll = useRef<ScrollViewInstance>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const send = async () => {
    const body = draft.trim();
    if (!body || sending) return;
    setDraft('');
    setSending(true);
    try { await onSend(body); } catch (e) { setDraft(body); toast(friendlyError(e)); } finally { setSending(false); }
  };

  return (
    <Screen scroll={false} keyboard>
      {header}
      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ paddingVertical: 8, flexGrow: 1 }}
        keyboardShouldPersistTaps="handled" onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}>
        {loading ? <Loading />
          : messages?.length ? <Bubbles messages={messages} meId={meId} showAuthors={showAuthors} />
          : <Sub style={{ textAlign: 'center', marginTop: 40 }}>{empty}</Sub>}
      </ScrollView>
      {footer ?? (
        <View style={s.composer}>
          <TextInput value={draft} onChangeText={setDraft} placeholder={placeholder} placeholderTextColor={color.mute}
            style={[s.input, noOutline]} accessibilityLabel={placeholder} onSubmitEditing={send} returnKeyType="send"
            blurOnSubmit={false} maxLength={1000} multiline={false} />
          <Button label="Send" onPress={send} disabled={!draft.trim()} loading={sending} />
        </View>
      )}
    </Screen>
  );
}

export const chatStyles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: color.line },
  title: { color: color.ink, fontFamily: font.bold, fontSize: 18 },
  sub: { color: color.mute, fontFamily: font.regular, fontSize: 13 },
});

const s = StyleSheet.create({
  composer: { flexDirection: 'row', gap: 8, alignItems: 'center', paddingVertical: 10, borderTopWidth: 1, borderTopColor: color.line },
  input: {
    flex: 1, minHeight: 46, borderRadius: 12, backgroundColor: color.field, borderWidth: 1, borderColor: color.line,
    paddingHorizontal: 14, color: color.ink, fontFamily: font.regular, fontSize: 16,
  },
  msg: { backgroundColor: color.bubble, borderRadius: 14, paddingVertical: 8, paddingHorizontal: 12, marginVertical: 4, maxWidth: '85%', alignSelf: 'flex-start' },
  msgMe: { backgroundColor: color.acc, alignSelf: 'flex-end' },
  msgAuthor: { color: color.ink, opacity: 0.7, fontFamily: font.semibold, fontSize: 11 },
  msgBody: { color: color.ink, fontFamily: font.regular, fontSize: 15, lineHeight: 21 },
  locked: { fontStyle: 'italic', opacity: 0.7, fontSize: 13 },
  system: { color: color.mute, fontFamily: font.regular, fontSize: 12, textAlign: 'center', marginVertical: 8 },
});
