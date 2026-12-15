import { Pressable, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { ChatView, chatStyles } from '../../../components/ChatView';
import { AvatarStack } from '../../../components/people';
import { BackButton, Sub } from '../../../components/ui';
import { useGroup, useMarkChatRead, useMe, useMessages, useSendMessage } from '../../../data/hooks';
import { color, font } from '../../../lib/theme';
import { whenLabel } from '../../../lib/time';
import { approvedMembers } from '../../../lib/types';

/** A group's chat on its own screen (from the Chats tab). Tap the header for the group page. */
export default function GroupChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe().data;
  const g = useGroup(id).data;
  const inGroup = g?.myStatus === 'approved';
  const q = useMessages(id, inGroup);
  const send = useSendMessage(id);
  useMarkChatRead('group', id, q.data?.at(-1)?.id, inGroup && !!q.data);
  const st = g?.showtime;

  return (
    <ChatView
      header={(
        <>
          <BackButton />
          <Pressable accessibilityRole="button" accessibilityLabel="Group details" accessibilityHint="Opens the group page"
            onPress={() => router.push(`/group/${id}`)} style={chatStyles.head}>
            <View style={{ flex: 1 }}>
              <Text style={chatStyles.title} numberOfLines={1} accessibilityRole="header">{st?.movie.title ?? 'Group chat'}</Text>
              {st && <Text style={chatStyles.sub} numberOfLines={1}>{whenLabel(st.startsAt, undefined, st.theater.tz)} · {st.theater.name}</Text>}
            </View>
            {g && <AvatarStack people={approvedMembers(g).map((m) => m.person)} max={4} />}
            <Text style={{ color: color.mute, fontFamily: font.regular, fontSize: 20 }}>›</Text>
          </Pressable>
        </>
      )}
      messages={inGroup ? q.data : []}
      loading={!g || (inGroup && q.isPending)}
      meId={me?.id}
      showAuthors
      empty="Say hi to the group."
      placeholder="Message the group"
      onSend={(body) => send.mutateAsync(body)}
      footer={!g || inGroup ? undefined : <Sub style={{ textAlign: 'center', paddingVertical: 14 }}>Group chat opens once you join.</Sub>}
    />
  );
}
