import { useEffect, useMemo } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { backend } from './index';
import type { GroupFilter, ShowtimeFilter } from './backend';
import type { NewGroupInput, ReportReason, Theater, Visibility } from '../lib/types';
import { DEFAULT_ZIP, setPlaceTz, usePlace, useStarred } from '../lib/theaterPref';

export const qk = {
  movies: ['movies'] as const,
  theaters: ['theaters'] as const,
  showtime: (id: string) => ['showtime', id] as const,
  showtimes: (f: object) => ['showtimes', f] as const,
  groups: (f: object) => ['groups', f] as const,
  myGroups: ['groups', 'mine'] as const,
  group: (id: string) => ['group', id] as const,
  messages: (id: string) => ['messages', id] as const,
  me: ['me'] as const,
  chats: ['chats'] as const,
  dm: (userId: string) => ['dm', userId] as const,
  nearby: (zip: string, chains?: readonly string[] | null) => ['nearby', zip, chains?.length ? [...chains].sort().join(',') : 'all'] as const,
  user: (username: string) => ['user', username] as const,
  friends: ['friends'] as const,
  // Under 'groups' so every group change (join, leave, invite) refreshes it too.
  friendPlans: ['groups', 'friends'] as const,
};

export const useMovies = () => useQuery({ queryKey: qk.movies, queryFn: () => backend.listMovies(), staleTime: 10 * 60_000 });
export const useTheaters = () => useQuery({ queryKey: qk.theaters, queryFn: () => backend.listTheaters(), staleTime: 60 * 60_000 });
/** A film's upcoming times; refreshed by the sync every other day, so cache it a while. */
export const useShowtimes = (f: ShowtimeFilter, enabled = true, pollUntil?: number) =>
  useQuery({
    queryKey: qk.showtimes(f), queryFn: () => backend.listShowtimes(f), staleTime: 15 * 60_000,
    enabled: enabled && !!(f.movieId || f.theaterId || f.theaterIds?.length),
    // While a theater's first sync runs: check every 8 s until times arrive (or `pollUntil` passes).
    refetchInterval: (q) => (pollUntil && Date.now() < pollUntil && !q.state.data?.length ? 8000 : false),
  });
/**
 * The 10 theaters nearest your ZIP (of the chains you picked) (Times Square until you enter one), closest first.
 * Also sets the time zone day labels use, from the nearest theater.
 */
export function useNearbyTheaters() {
  const { zip, chains } = usePlace();
  const q = useQuery({
    queryKey: qk.nearby(zip ?? DEFAULT_ZIP, chains), queryFn: () => backend.nearbyTheaters(zip ?? DEFAULT_ZIP, 10, chains),
    staleTime: 24 * 3_600_000, placeholderData: keepPreviousData,
  });
  const tz = q.data?.[0]?.theater.tz;
  useEffect(() => { if (tz) setPlaceTz(tz); }, [tz]);
  return q;
}
/** A theater in your list: one of the 10 nearest (with its distance) or one you starred elsewhere. */
export type MyTheater = { theater: Theater; miles: number | null; starred: boolean };
/** Your theaters: starred first, then the rest of the 10 nearest, closest first. */
export function useMyTheaters() {
  const q = useNearbyTheaters();
  const { chains } = usePlace();
  const allStars = useStarred();
  // Stars saved before chains existed have no chain: they're AMCs.
  const stars = useMemo(() => allStars.filter((t) => !chains || chains.includes(t.chain ?? 'amc')), [allStars, chains]);
  const data = useMemo((): MyTheater[] | undefined => {
    if (!q.data) return undefined;
    const ids = new Set(stars.map((t) => t.id));
    const near = q.data.map((n) => ({ theater: n.theater, miles: n.miles, starred: ids.has(n.theater.id) }));
    const far = stars.filter((t) => !near.some((n) => n.theater.id === t.id)).map((t) => ({ theater: { ...t, chain: t.chain ?? 'amc' }, miles: null, starred: true }));
    return [...near.filter((n) => n.starred), ...far, ...near.filter((n) => !n.starred)];
  }, [q.data, stars]);
  return { data, isPending: q.isPending, isError: q.isError, isFetching: q.isFetching, refetch: q.refetch };
}
/** Exact username lookup for adding friends; only runs for something that could be a username. */
export const useFindUser = (username: string) =>
  useQuery({ queryKey: qk.user(username), queryFn: () => backend.findUser(username), enabled: /^[a-z0-9_.]{3,20}$/.test(username), staleTime: 30_000 });
export const useShowtime = (id: string) => useQuery({ queryKey: qk.showtime(id), queryFn: () => backend.getShowtime(id) });
export const useGroups = (f: GroupFilter) =>
  useQuery({ queryKey: qk.groups(f), queryFn: () => backend.listGroups(f) });
export const useMyGroups = () => useQuery({ queryKey: qk.myGroups, queryFn: () => backend.myGroups() });
export const usePastGroups = () => useQuery({ queryKey: ['groups', 'past'], queryFn: () => backend.pastGroups() });
export const useGroup = (id: string) => useQuery({ queryKey: qk.group(id), queryFn: () => backend.getGroup(id) });
export const useFriends = () => useQuery({ queryKey: qk.friends, queryFn: () => backend.listFriends() });
export const useFriendPlans = () => useQuery({ queryKey: qk.friendPlans, queryFn: () => backend.friendPlans() });
export const useMe = () => useQuery({ queryKey: qk.me, queryFn: () => backend.getMe() });

/** Chat messages, kept live with a realtime subscription. Also refreshes the group (joins, leaves, seats). */
export function useMessages(groupId: string, enabled: boolean) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    return backend.subscribeMessages(groupId, () => {
      qc.invalidateQueries({ queryKey: qk.messages(groupId) });
      qc.invalidateQueries({ queryKey: qk.group(groupId) });
    });
  }, [groupId, enabled, qc]);
  return useQuery({ queryKey: qk.messages(groupId), queryFn: () => backend.listMessages(groupId), enabled });
}

/** Your one-on-one chats, newest first. Kept fresh by `useChatsLive` (and a slow poll as a backstop). */
export const useChats = () =>
  useQuery({ queryKey: qk.chats, queryFn: () => backend.listChats(), refetchInterval: 60_000 });
/** Mount once (the tab bar): refreshes chats, open conversations and unread counts when a message arrives. */
export function useChatsLive(enabled: boolean) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    return backend.subscribeChats(() => {
      qc.invalidateQueries({ queryKey: qk.chats });
      qc.invalidateQueries({ queryKey: ['dm'] });
    });
  }, [enabled, qc]);
}
export const useDirectMessages = (userId: string) =>
  useQuery({ queryKey: qk.dm(userId), queryFn: () => backend.listDirectMessages(userId) });
export function useSendDirectMessage(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: string) => backend.sendDirectMessage(userId, body),
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: qk.dm(userId) }), qc.invalidateQueries({ queryKey: qk.chats })]),
  });
}
/**
 * Marks a chat read whenever `latest` (the newest message's id) changes while it's open,
 * then refreshes the unread dots.
 */
export function useMarkChatRead(kind: 'group' | 'dm', id: string, latest: string | undefined, enabled = true) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled || !id) return;
    backend.markChatRead(kind, id).then(() => qc.invalidateQueries({ queryKey: qk.chats }), () => {});
  }, [kind, id, latest, enabled, qc]);
}

/** After any group change, everything that shows counts or membership is stale. */
function useInvalidateGroups() {
  const qc = useQueryClient();
  return () => Promise.all([
    qc.invalidateQueries({ queryKey: ['groups'] }),
    qc.invalidateQueries({ queryKey: ['group'] }),
    qc.invalidateQueries({ queryKey: ['messages'] }),
  ]);
}

export function useJoinGroup() {
  const done = useInvalidateGroups();
  return useMutation({
    mutationFn: ({ id, inviteCode }: { id: string; inviteCode?: string }) => backend.joinGroup(id, inviteCode),
    onSuccess: done,
  });
}
export function useCreateGroup() {
  const done = useInvalidateGroups();
  return useMutation({ mutationFn: (i: NewGroupInput) => backend.createGroup(i), onSuccess: done });
}
export function useLeaveGroup() {
  const done = useInvalidateGroups();
  return useMutation({ mutationFn: (id: string) => backend.leaveGroup(id), onSuccess: done });
}
export function useRespondToRequest() {
  const done = useInvalidateGroups();
  return useMutation({
    mutationFn: (a: { groupId: string; userId: string; approve: boolean }) => backend.respondToRequest(a.groupId, a.userId, a.approve),
    onSuccess: done,
  });
}
export function useSetSeat() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (a: { groupId: string; seat: string | null }) => backend.setSeat(a.groupId, a.seat),
    onSuccess: (_d, a) => qc.invalidateQueries({ queryKey: qk.group(a.groupId) }),
  });
}
export function useSendMessage(groupId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: string) => backend.sendMessage(groupId, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.messages(groupId) }),
  });
}
export function useBlockUser() {
  const done = useInvalidateGroups();
  return useMutation({ mutationFn: (userId: string) => backend.blockUser(userId), onSuccess: done });
}
export function useReportUser() {
  return useMutation({
    mutationFn: (a: { userId: string; groupId?: string; reason: ReportReason; details?: string }) => backend.reportUser(a),
  });
}

export function useSetGroupVisibility() {
  const done = useInvalidateGroups();
  return useMutation({
    mutationFn: (a: { id: string; visibility: Visibility }) => backend.setGroupVisibility(a.id, a.visibility),
    onSuccess: done,
  });
}
export function useInviteFriends() {
  const done = useInvalidateGroups();
  return useMutation({
    mutationFn: (a: { groupId: string; userIds: string[] }) => backend.inviteFriends(a.groupId, a.userIds),
    onSuccess: done,
  });
}

/** Friend changes also change which groups you can see. */
function useInvalidateFriends() {
  const qc = useQueryClient();
  const groups = useInvalidateGroups();
  return () => Promise.all([qc.invalidateQueries({ queryKey: qk.friends }), groups()]);
}
export const useMyFriendCode = (enabled: boolean) =>
  useQuery({ queryKey: ['friendCode'], queryFn: () => backend.myFriendCode(), enabled, staleTime: Infinity });
export const useFriendLink = (code: string) =>
  useQuery({ queryKey: ['friendLink', code], queryFn: () => backend.previewFriendLink(code) });
export function useResetFriendCode() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: () => backend.resetFriendCode(), onSuccess: (c) => qc.setQueryData(['friendCode'], c) });
}
export function useAddFriendByLink() {
  const qc = useQueryClient();
  const done = useInvalidateFriends();
  return useMutation({
    mutationFn: (code: string) => backend.addFriendByLink(code),
    onSuccess: (_s, code) => Promise.all([done(), qc.invalidateQueries({ queryKey: ['friendLink', code] })]),
  });
}
export function useAddFriend() {
  const done = useInvalidateFriends();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (userId: string) => backend.addFriend(userId), onSuccess: () => Promise.all([done(), qc.invalidateQueries({ queryKey: ['user'] })]) });
}
export function useRespondToFriend() {
  const done = useInvalidateFriends();
  return useMutation({
    mutationFn: (a: { userId: string; accept: boolean }) => backend.respondToFriend(a.userId, a.accept),
    onSuccess: done,
  });
}
export function useRemoveFriend() {
  const done = useInvalidateFriends();
  return useMutation({ mutationFn: (userId: string) => backend.removeFriend(userId), onSuccess: done });
}
