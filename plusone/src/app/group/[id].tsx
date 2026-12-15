import { useRef, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, TextInput, View, type ScrollViewInstance } from 'react-native';
import * as ExpoLinking from 'expo-linking';
import { openAmc } from '../../lib/amc';
import { router, useLocalSearchParams } from 'expo-router';
import { More } from '../../components/icons';
import { Avatar, PersonRow } from '../../components/people';
import { Screen } from '../../components/Screen';
import { Sheet, SheetItem } from '../../components/Sheet';
import { useToast } from '../../components/Toast';
import { BackButton, Button, ErrorView, H1, H2, Loading, Note, Sub } from '../../components/ui';
import { friendlyError } from '../../data';
import {
  useBlockUser, useFriends, useGroup, useInviteFriends, useJoinGroup, useLeaveGroup, useMe, useMessages, useReportUser,
  useMarkChatRead, useRespondToRequest, useSendMessage, useSetGroupVisibility, useSetSeat,
} from '../../data/hooks';
import { color, font } from '../../lib/theme';
import { whenLabel } from '../../lib/time';
import { approvedMembers, displayName, type Person, type ReportReason } from '../../lib/types';
import { useSignedInAction } from '../../lib/authGate';

const SEAT = /^[A-Z]{1,2}\d{1,2}$/;
const REASONS: { value: ReportReason; label: string }[] = [
  { value: 'harassment', label: 'Harassment or hateful messages' },
  { value: 'unsafe', label: 'Made me feel unsafe' },
  { value: 'fake_profile', label: 'Not who they say they are' },
  { value: 'spam', label: 'Spam or selling something' },
  { value: 'no_show', label: 'Didn’t show up' },
  { value: 'other', label: 'Something else' },
];

export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const toast = useToast();
  const me = useMe().data;
  const q = useGroup(id);
  const g = q.data;
  const inGroup = g?.myStatus === 'approved';
  const chat = useMessages(id, inGroup);
  useMarkChatRead('group', id, chat.data?.at(-1)?.id, inGroup && !!chat.data);
  const join = useJoinGroup();
  const leave = useLeaveGroup();
  const respond = useRespondToRequest();
  const setSeat = useSetSeat();
  const send = useSendMessage(id);
  const block = useBlockUser();
  const report = useReportUser();
  const signedIn = useSignedInAction();
  const friends = useFriends();
  const inviteFriends = useInviteFriends();
  const setVisibility = useSetGroupVisibility();

  const scroll = useRef<ScrollViewInstance>(null);
  const [seat, setSeatText] = useState('');
  const [draft, setDraft] = useState('');
  const [target, setTarget] = useState<Person | null>(null);
  const [sheet, setSheet] = useState<'person' | 'report' | 'block' | 'leave' | 'invite' | null>(null);
  const closeSheet = () => { setSheet(null); setTarget(null); };

  if (q.isPending) return <Screen><BackButton /><Loading /></Screen>;
  if (q.isError || !g) return <Screen><BackButton /><ErrorView message={friendlyError(q.error)} onRetry={() => q.refetch()} /></Screen>;

  const going = approvedMembers(g);
  const requests = g.members.filter((m) => m.status === 'pending' && m.person.id !== me?.id);
  const full = going.length >= g.capacity;
  const host = going.find((m) => m.person.id === g.hostId)?.person;
  const isHost = me?.id === g.hostId;
  const st = g.showtime;

  const onJoin = () => signedIn(() => join.mutate({ id: g.id, inviteCode: g.inviteCode ?? undefined }, {
    onSuccess: (s) => toast(s === 'approved' ? 'You’re in. Buy your ticket on AMC next.' : `Request sent to ${host ? displayName(host) : 'the host'}`),
    onError: (e) => toast(friendlyError(e)),
  }));
  const onSeat = () => {
    const v = seat.trim().toUpperCase();
    if (!SEAT.test(v)) return toast('Use a seat like G10');
    setSeat.mutate({ groupId: g.id, seat: v }, { onSuccess: () => { setSeatText(''); toast('Seat posted'); } });
  };
  const onSend = () => {
    const body = draft.trim();
    if (!body) return;
    setDraft('');
    send.mutate(body, {
      onSuccess: () => setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 100),
      onError: (e) => { setDraft(body); toast(friendlyError(e)); },
    });
  };
  const onInvite = () => {
    const url = ExpoLinking.createURL(`/invite/${g.inviteCode}`);
    Share.share({ message: `Come see ${st.movie.title} with us, ${whenLabel(st.startsAt, undefined, st.theater.tz)} at ${st.theater.name}. Join on PlusOne: ${url}` });
  };

  const myFriends = (friends.data ?? []).filter((f) => f.state === 'friends').map((f) => f.person);
  const isPrivate = g.visibility === 'private';
  const onToggleVisibility = () => {
    const next = isPrivate ? 'public' : 'private';
    setVisibility.mutate({ id: g.id, visibility: next }, {
      onSuccess: () => toast(next === 'public' ? 'Group is public. Anyone on PlusOne can find it.' : 'Group is private. Only your friends and people you invite can see it.'),
      onError: (e) => toast(friendlyError(e)),
    });
  };

  let action;
  if (inGroup) {
    action = <Button label="Buy your ticket on AMC ↗" accessibilityHint="Opens the AMC app, or AMC's site, to buy your ticket"
      onPress={() => openAmc(st.theater)} />;
  } else if (g.myStatus === 'pending') {
    action = <Button variant="ghost" disabled label={`Request sent to ${host ? displayName(host) : 'host'}`} />;
  } else if (full) {
    action = <Button variant="ghost" disabled label="Group is full" />;
  } else {
    action = <Button label={g.joinMode === 'open' ? 'Join group' : 'Request to join'} loading={join.isPending} onPress={onJoin} />;
  }

  return (
    <Screen keyboard scrollRef={scroll}>
      <BackButton />
      <H1>{st.movie.title}</H1>
      <Sub style={{ marginBottom: 14 }}>{st.theater.name} · {whenLabel(st.startsAt, undefined, st.theater.tz)}{g.visibility === 'private' ? ' · Private group' : ''}</Sub>

      {action}

      {inGroup && (
        <Text style={s.pin}>📍 Meet: lobby by concessions, 15 min before. Tickets are bought on AMC; post your seat so the group can sit together.</Text>
      )}
      {inGroup && (
        <View style={s.inviteRow}>
          <Button label="Invite friends" variant="ghost" style={{ flex: 1 }} onPress={() => setSheet('invite')} />
          {isPrivate && g.inviteCode && <Button label="Share link" variant="ghost" style={{ flex: 1 }} onPress={onInvite} />}
        </View>
      )}
      {isHost && (
        <View style={s.vis}>
          <View style={{ flex: 1 }}>
            <Text style={s.visTitle}>{isPrivate ? 'Private' : 'Public'}</Text>
            <Text style={s.visSub}>{isPrivate
              ? 'Your friends see it next to your name and can join. Others need your link.'
              : 'Anyone on PlusOne can find it on the showtime.'}</Text>
          </View>
          <Button compact variant="ghost" label={isPrivate ? 'Make public' : 'Make private'}
            loading={setVisibility.isPending} onPress={onToggleVisibility} />
        </View>
      )}

      {isHost && requests.length > 0 && (
        <>
          <H2>Requests · {requests.length}</H2>
          {requests.map((m) => (
            <PersonRow key={m.person.id} person={m.person} right={
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <Button compact variant="ghost" label="Decline"
                  onPress={() => respond.mutate({ groupId: g.id, userId: m.person.id, approve: false })} />
                <Button compact label="Approve" disabled={full}
                  onPress={() => respond.mutate({ groupId: g.id, userId: m.person.id, approve: true }, { onError: (e) => toast(friendlyError(e)) })} />
              </View>
            } />
          ))}
        </>
      )}

      <H2>Who’s going · {going.length} of {g.capacity}</H2>
      {going.map((m) => {
        const isMe = m.person.id === me?.id;
        return (
          <PersonRow key={m.person.id} person={m.person}
            tag={[m.person.id === g.hostId && 'Host', isMe && 'You'].filter(Boolean).join(' · ') || undefined}
            right={
              <View style={s.right}>
                <Text style={s.seat}>{m.seat ? `Seat ${m.seat}` : 'No seat yet'}</Text>
                {!isMe && (
                  <Pressable accessibilityRole="button" accessibilityLabel={`Options for ${displayName(m.person)}`} hitSlop={10}
                    onPress={() => { setTarget(m.person); setSheet('person'); }} style={s.more}>
                    <More />
                  </Pressable>
                )}
              </View>
            } />
        );
      })}

      {inGroup ? (
        <>
          <View style={s.send}>
            <TextInput value={seat} onChangeText={setSeatText} placeholder="My seat, e.g. G10" placeholderTextColor={color.mute}
              autoCapitalize="characters" maxLength={4} style={s.input} accessibilityLabel="Your seat" onSubmitEditing={onSeat} />
            <Button label="Post seat" style={{ alignSelf: 'auto' }} onPress={onSeat} loading={setSeat.isPending} />
          </View>

          <H2>Group chat</H2>
          {chat.data?.length ? chat.data.map((m) => m.kind === 'system'
            ? <Text key={m.id} style={s.system}>{m.body}</Text>
            : (
              <View key={m.id} style={[s.msg, m.userId === me?.id && s.msgMe]}>
                <Text style={[s.msgAuthor, m.userId === me?.id && { color: color.accInk }]}>{m.userId === me?.id ? 'You' : m.authorName}</Text>
                <Text style={[s.msgBody, m.userId === me?.id && { color: color.accInk }]}>{m.body}</Text>
              </View>
            ))
            : <Sub>Say hi to the group.</Sub>}

          <View style={s.send}>
            <TextInput value={draft} onChangeText={setDraft} placeholder="Message the group" placeholderTextColor={color.mute}
              style={s.input} accessibilityLabel="Message the group" onSubmitEditing={onSend} returnKeyType="send" maxLength={1000} />
            <Button label="Send" onPress={onSend} />
          </View>

          <Button label="Leave group" variant="ghost" style={{ marginTop: 18 }} onPress={() => setSheet('leave')} />
        </>
      ) : <Sub style={{ marginTop: 14 }}>Group chat opens once you join.</Sub>}

      <Note>Groups meet only inside the theater. Last names and emails stay hidden.</Note>

      {/* Per-person actions */}
      <Sheet visible={sheet === 'person'} onClose={closeSheet} title={target ? displayName(target) : ''}>
        <SheetItem label="Report" hint="Our team reviews every report" onPress={() => setSheet('report')} />
        <SheetItem label="Block" danger hint="You won’t see their messages or be grouped with them again" onPress={() => setSheet('block')} />
      </Sheet>

      <Sheet visible={sheet === 'report'} onClose={closeSheet} title={`Why are you reporting ${target ? displayName(target) : ''}?`}>
        {REASONS.map((r) => (
          <SheetItem key={r.value} label={r.label} onPress={() => {
            if (target) report.mutate({ userId: target.id, groupId: g.id, reason: r.value });
            closeSheet();
            toast('Report sent. Thanks for keeping PlusOne safe.');
          }} />
        ))}
      </Sheet>

      <Sheet visible={sheet === 'block'} onClose={closeSheet} title={`Block ${target ? displayName(target) : ''}?`}>
        <SheetItem label="Block" danger hint="They aren’t told. You can still leave this group." onPress={() => {
          if (target) block.mutate(target.id, { onSuccess: () => toast(`Blocked ${displayName(target)}`) });
          closeSheet();
        }} />
      </Sheet>

      <Sheet visible={sheet === 'invite'} onClose={closeSheet} title="Invite friends">
        {myFriends.length === 0 && <Sub style={{ paddingVertical: 12 }}>Add friends from the Friends tab first.</Sub>}
        {myFriends.map((p) => {
          const isGoing = going.some((m) => m.person.id === p.id);
          const wasInvited = g.invitedIds.includes(p.id);
          return (
            <View key={p.id} style={s.friendRow}>
              <Avatar person={p} size={32} />
              <Text style={s.friendName}>{displayName(p)}</Text>
              {isGoing ? <Text style={s.visSub}>Going</Text>
                : wasInvited ? <Text style={s.visSub}>Invited</Text>
                : <Button compact label="Invite" accessibilityLabel={`Invite ${displayName(p)}`}
                    onPress={() => inviteFriends.mutate({ groupId: g.id, userIds: [p.id] }, {
                      onSuccess: () => toast(`Invited ${p.firstName}. They can join without approval.`),
                      onError: (e) => toast(friendlyError(e)),
                    })} />}
            </View>
          );
        })}
      </Sheet>

      <Sheet visible={sheet === 'leave'} onClose={closeSheet}
        title={isHost && going.length > 1 ? 'Leave? The next member becomes host.' : 'Leave this group?'}>
        <SheetItem label="Leave group" danger onPress={() => {
          closeSheet();
          leave.mutate(g.id, { onSuccess: () => { toast('You left the group'); if (router.canGoBack()) router.back(); } });
        }} />
      </Sheet>
    </Screen>
  );
}

const s = StyleSheet.create({
  inviteRow: { flexDirection: 'row', gap: 8 },
  vis: {
    flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10,
    backgroundColor: color.card, borderWidth: 1, borderColor: color.line, borderRadius: 12, padding: 12,
  },
  visTitle: { color: color.ink, fontFamily: font.semibold, fontSize: 14 },
  visSub: { color: color.mute, fontFamily: font.regular, fontSize: 13, lineHeight: 18 },
  friendRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  friendName: { flex: 1, color: color.ink, fontFamily: font.semibold, fontSize: 15 },
  pin: { backgroundColor: color.bubble, borderRadius: 12, padding: 12, color: color.ink, fontFamily: font.regular, fontSize: 14, lineHeight: 20, marginVertical: 10, overflow: 'hidden' },
  right: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  seat: { color: color.mute, fontFamily: font.regular, fontSize: 13 },
  more: { width: 32, height: 44, alignItems: 'center', justifyContent: 'center' },
  send: { flexDirection: 'row', gap: 8, marginTop: 10 },
  input: {
    flex: 1, backgroundColor: color.field, borderWidth: 1, borderColor: color.line, borderRadius: 12, paddingHorizontal: 12,
    minHeight: 46, fontSize: 16, color: color.ink, fontFamily: font.regular,
  },
  msg: { backgroundColor: color.bubble, borderRadius: 14, paddingVertical: 8, paddingHorizontal: 12, marginVertical: 6, maxWidth: '85%', alignSelf: 'flex-start' },
  msgMe: { backgroundColor: color.acc, alignSelf: 'flex-end' },
  msgAuthor: { color: color.ink, opacity: 0.7, fontFamily: font.semibold, fontSize: 11 },
  msgBody: { color: color.ink, fontFamily: font.regular, fontSize: 14, lineHeight: 20 },
  system: { color: color.mute, fontFamily: font.regular, fontSize: 12, textAlign: 'center', marginVertical: 6 },
});
