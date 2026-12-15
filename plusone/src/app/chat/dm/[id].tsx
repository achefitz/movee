import { Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { ChatView, chatStyles } from '../../../components/ChatView';
import { Avatar } from '../../../components/people';
import { BackButton, Sub } from '../../../components/ui';
import { useChats, useDirectMessages, useFriends, useMarkChatRead, useMe, useSendDirectMessage } from '../../../data/hooks';
import { displayName } from '../../../lib/types';

/** One-on-one chat with a friend. */
export default function DirectChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe().data;
  const friends = useFriends();
  const chats = useChats();
  const q = useDirectMessages(id);
  const send = useSendDirectMessage(id);
  const friend = friends.data?.find((f) => f.person.id === id);
  const person = friend?.person ?? chats.data?.find((t) => t.id === id)?.person;
  const canSend = friend?.state === 'friends';
  useMarkChatRead('dm', id, q.data?.at(-1)?.id, !!q.data);

  return (
    <ChatView
      header={(
        <>
          <BackButton />
          <View style={chatStyles.head}>
            {person && <Avatar person={person} size={36} />}
            <View style={{ flex: 1 }}>
              <Text style={chatStyles.title} accessibilityRole="header">{person ? displayName(person) : 'Chat'}</Text>
              <Text style={chatStyles.sub}>{person?.username ? `@${person.username} · ` : ''}🔒 End-to-end encrypted</Text>
            </View>
          </View>
        </>
      )}
      messages={q.data}
      loading={q.isPending}
      meId={me?.id}
      showAuthors={false}
      empty={person ? `Say hi to ${person.firstName}.` : 'No messages yet.'}
      placeholder={person ? `Message ${person.firstName}` : 'Message'}
      onSend={(body) => send.mutateAsync(body)}
      footer={friends.isPending || canSend ? undefined : <Sub style={{ textAlign: 'center', paddingVertical: 14 }}>You can only message friends.</Sub>}
    />
  );
}
