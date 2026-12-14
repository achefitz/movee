import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View, Text, StyleSheet, Platform, ScrollView, TextInput,
  TouchableOpacity, Image, Modal, FlatList, ActivityIndicator,
  Animated,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { ApiError, apiFetch } from '@/services/api';
import Colors from '@/constants/colors';
import { useAppContext } from '@/context/AppContext';
import { useAuth } from '@/context/AuthContext';
import { MediaItem } from '@/services/tmdb';
import { MediaDetailModal } from '@/components/MediaDetailModal';
import { WatchParties } from '@/components/WatchParties';
import { RatingBadge, type Thumbs } from '@/components/RatingBadge';

type Friend = {
  username: string;
  /** 'pending' = waiting for a private account to approve. */
  status: 'accepted' | 'pending';
  since: number;
  isPrivate?: boolean;
};

type FriendEvent = {
  item: MediaItem; action: 'liked' | 'watched'; timestamp: number; friendUsername: string;
  /** Their rating, for watched titles. */
  rating?: Thumbs; stars?: number;
};

type UserMatch = { username: string; isPrivate: boolean; followStatus: 'accepted' | 'pending' | null; followsYou: boolean };

type FollowLists = { following: Friend[]; followers: Friend[]; requests: Friend[] };

// Follows live on the server. You see likes/watches of accounts you follow once they're
// accepted (public accounts accept automatically; private ones approve each request).
async function loadFollows(): Promise<FollowLists> {
  try {
    return await apiFetch<FollowLists>('/api/follows');
  } catch {
    return { following: [], followers: [], requests: [] };
  }
}

async function loadFriendsActivity(): Promise<FriendEvent[]> {
  try {
    return (await apiFetch<{ events: FriendEvent[] }>('/api/follows/activity?limit=20')).events;
  } catch {
    return [];
  }
}

function relativeTime(ts: number): string {
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export default function SocialScreen() {
  const insets = useSafeAreaInsets();
  const topPad = Platform.OS === 'web' ? Math.max(insets.top, 12) : insets.top;
  const { user } = useAuth();
  const { savedItems, watchedItems, activityLog, deckCache } = useAppContext();

  const [friends, setFriends] = useState<Friend[]>([]); // accounts you follow
  const [followers, setFollowers] = useState<Friend[]>([]);
  const [requests, setRequests] = useState<Friend[]>([]);
  const [friendActivity, setFriendActivity] = useState<FriendEvent[]>([]);
  const [inputUsername, setInputUsername] = useState('');
  const [addError, setAddError] = useState('');
  const [addSuccess, setAddSuccess] = useState('');
  // Find people: accounts matching what's typed, shown under the box as you type.
  const [matches, setMatches] = useState<UserMatch[]>([]);
  const [matching, setMatching] = useState(false);
  const [matchedFor, setMatchedFor] = useState('');
  const [loadingFriends, setLoadingFriends] = useState(true);
  const [activityModalVisible, setActivityModalVisible] = useState(false);
  const [selectedTitle, setSelectedTitle] = useState<MediaItem | null>(null);



  const currentUser = user?.username ?? '';

  useEffect(() => {
    if (!currentUser) return;
    let cancelled = false;
    Promise.all([loadFollows(), loadFriendsActivity()]).then(([lists, events]) => {
      if (cancelled) return;
      setFriends(lists.following);
      setFollowers(lists.followers);
      setRequests(lists.requests);
      setFriendActivity(events);
      setLoadingFriends(false);
    });
    return () => { cancelled = true; };
  }, [currentUser]);

  const openProfile = useCallback((username: string) => {
    router.push({ pathname: '/user/[username]', params: { username: username.replace(/^@/, '') } });
  }, []);

  const refreshFollows = useCallback(async () => {
    const [lists, events] = await Promise.all([loadFollows(), loadFriendsActivity()]);
    setFriends(lists.following);
    setFollowers(lists.followers);
    setRequests(lists.requests);
    setFriendActivity(events);
  }, []);

  useEffect(() => {
    const text = inputUsername.trim().replace(/^@/, '');
    if (!text) { setMatches([]); setMatching(false); setMatchedFor(''); return; }
    setMatching(true);
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const r = await apiFetch<{ users: UserMatch[] }>(`/api/users?q=${encodeURIComponent(text)}`, { signal: ctrl.signal });
        if (!ctrl.signal.aborted) { setMatches(r.users); setMatchedFor(text); }
      } catch {
        if (!ctrl.signal.aborted) setMatches([]);
      } finally {
        if (!ctrl.signal.aborted) setMatching(false);
      }
    }, 200);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [inputUsername]);

  const followFromSearch = useCallback(async (m: UserMatch) => {
    setAddError('');
    try {
      const { follow } = await apiFetch<{ follow: Friend }>('/api/follows', { body: { username: m.username } });
      setFriends(prev => [...prev.filter(f => f.username !== follow.username), follow]);
      setMatches(prev => prev.map(x => x.username === m.username ? { ...x, followStatus: follow.status } : x));
      if (follow.status === 'accepted') setFriendActivity(await loadFriendsActivity());
    } catch (e) {
      setAddError(e instanceof ApiError ? e.message : "Couldn't reach the server. Try again.");
    }
  }, []);

  const handleAddFriend = useCallback(async () => {
    setAddError('');
    setAddSuccess('');
    let username = inputUsername.trim();
    if (!username) {
      setAddError('Please enter a username.');
      return;
    }
    if (!username.startsWith('@')) username = '@' + username;
    if (username.toLowerCase() === currentUser.toLowerCase()) {
      setAddError("You can't follow yourself.");
      return;
    }
    try {
      const { follow } = await apiFetch<{ follow: Friend }>('/api/follows', { body: { username } });
      setFriends(prev => [...prev, follow]);
      setInputUsername('');
      setAddSuccess(follow.status === 'pending'
        ? `${follow.username} is private — request sent.`
        : `Following ${follow.username}!`);
      setTimeout(() => setAddSuccess(''), 3000);
      if (follow.status === 'accepted') setFriendActivity(await loadFriendsActivity());
    } catch (e) {
      setAddError(e instanceof ApiError ? e.message : "Couldn't reach the server. Try again.");
    }
  }, [inputUsername, currentUser]);

  /** Unfollow, or cancel a pending request. */
  const handleRemoveFriend = useCallback(async (username: string) => {
    setFriends(prev => prev.filter(f => f.username !== username));
    setFriendActivity(prev => prev.filter(a => a.friendUsername !== username));
    try {
      await apiFetch(`/api/follows/${encodeURIComponent(username)}`, { method: 'DELETE' });
    } catch {}
  }, []);

  const handleRequest = useCallback(async (username: string, decision: 'approve' | 'decline') => {
    setRequests(prev => prev.filter(r => r.username !== username));
    try {
      await apiFetch(`/api/follows/requests/${encodeURIComponent(username)}/${decision}`, { method: 'POST' });
    } catch {}
    refreshFollows();
  }, [refreshFollows]);

  const handleRemoveFollower = useCallback(async (username: string) => {
    setFollowers(prev => prev.filter(f => f.username !== username));
    try {
      await apiFetch(`/api/follows/followers/${encodeURIComponent(username)}`, { method: 'DELETE' });
    } catch {}
  }, []);


  const recentActivity = useMemo(() => activityLog.slice(0, 10), [activityLog]);

  const combinedActivity = useMemo(() => {
    const myEvents = recentActivity.map(e => ({ ...e, actorLabel: 'You', isMine: true }));
    const frEvents = friendActivity.slice(0, 10).map(e => ({ ...e, actorLabel: e.friendUsername, isMine: false }));
    return [...myEvents, ...frEvents].sort((a, b) => b.timestamp - a.timestamp).slice(0, 20);
  }, [recentActivity, friendActivity]);


  if (!user) {
    return (
      <View style={[styles.container, { paddingTop: topPad }]}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Social</Text>
        </View>
        <View style={styles.centered}>
          <Ionicons name="people-outline" size={56} color={Colors.textMuted} />
          <Text style={styles.emptyText}>Sign in to use the Social tab.</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: topPad }]}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Social</Text>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <WatchParties
          friends={[...new Set([
            ...friends.filter(f => f.status === 'accepted').map(f => f.username),
            ...followers.map(f => f.username),
          ])]}
        />

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Follow someone</Text>
          <View style={styles.inputRow}>
            <Ionicons name="search" size={17} color={Colors.textMuted} style={styles.searchIcon} />
            <TextInput
              style={[styles.input, styles.inputWithIcon]}
              placeholder="Search by username"
              placeholderTextColor={Colors.textMuted}
              value={inputUsername}
              onChangeText={t => { setInputUsername(t); setAddError(''); setAddSuccess(''); }}
              autoCapitalize="none"
              autoCorrect={false}
              onSubmitEditing={handleAddFriend}
              returnKeyType="search"
              accessibilityLabel="Search people by username"
            />
            {matching ? <ActivityIndicator size="small" color={Colors.accent} style={styles.searchSpinner} /> : null}
          </View>
          {!!inputUsername.trim().replace(/^@/, '') && (
            <View style={styles.matches}>
              {matches.map(m => {
                const label = m.followStatus === 'accepted' ? 'Following' : m.followStatus === 'pending' ? 'Requested' : m.followsYou ? 'Follow back' : 'Follow';
                return (
                  <View key={m.username} style={styles.matchRow}>
                    <TouchableOpacity
                      style={styles.profileLink}
                      onPress={() => openProfile(m.username)}
                      activeOpacity={0.7}
                      accessibilityRole="button"
                      accessibilityLabel={`View ${m.username}'s profile`}
                    >
                      <View style={styles.friendAvatar}>
                        <Text style={styles.friendAvatarText}>{m.username[1]?.toUpperCase() ?? '?'}</Text>
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <View style={styles.matchNameRow}>
                          <Text style={[styles.friendName, styles.matchName]} numberOfLines={1}>{m.username}</Text>
                          {m.isPrivate && <Ionicons name="lock-closed" size={12} color={Colors.textMuted} />}
                        </View>
                        {m.followsYou && <Text style={styles.matchSub}>Follows you</Text>}
                      </View>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.matchBtn, m.followStatus && styles.matchBtnDone]}
                      onPress={() => (m.followStatus ? openProfile(m.username) : followFromSearch(m))}
                      activeOpacity={0.8}
                      accessibilityRole="button"
                      accessibilityLabel={`${label} ${m.username}`}
                    >
                      <Text style={[styles.matchBtnText, m.followStatus && styles.matchBtnTextDone]}>{label}</Text>
                    </TouchableOpacity>
                  </View>
                );
              })}
              {!matching && matchedFor === inputUsername.trim().replace(/^@/, '').toLowerCase() && matches.length === 0 && (
                <Text style={styles.emptySmall}>No accounts match “{inputUsername.trim()}”.</Text>
              )}
            </View>
          )}
          {!!addError && <Text style={styles.errorText}>{addError}</Text>}
          {!!addSuccess && <Text style={styles.successText}>{addSuccess}</Text>}
        </View>

        {requests.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Requests ({requests.length})</Text>
            {requests.map(r => (
              <View key={r.username} style={styles.friendRow}>
                <TouchableOpacity
                  style={styles.profileLink}
                  onPress={() => openProfile(r.username)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={`View ${r.username}'s profile`}
                >
                  <View style={styles.friendAvatar}>
                    <Text style={styles.friendAvatarText}>{r.username[1]?.toUpperCase() ?? '?'}</Text>
                  </View>
                  <Text style={styles.friendName} numberOfLines={1}>{r.username}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.approveBtn}
                  onPress={() => handleRequest(r.username, 'approve')}
                  activeOpacity={0.8}
                  accessibilityLabel={`Approve ${r.username}`}
                >
                  <Text style={styles.approveBtnText}>Approve</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.declineBtn}
                  onPress={() => handleRequest(r.username, 'decline')}
                  activeOpacity={0.8}
                  accessibilityLabel={`Decline ${r.username}`}
                >
                  <Text style={styles.declineBtnText}>Decline</Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Following</Text>
          {loadingFriends ? (
            <ActivityIndicator color={Colors.accent} style={{ marginVertical: 12 }} />
          ) : friends.length === 0 ? (
            <Text style={styles.emptySmall}>You're not following anyone yet. Search by @username above.</Text>
          ) : (
            friends.map(friend => (
              <View key={friend.username} style={styles.friendRow}>
                <TouchableOpacity
                  style={styles.profileLink}
                  onPress={() => openProfile(friend.username)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={`View ${friend.username}'s profile`}
                >
                  <View style={styles.friendAvatar}>
                    <Text style={styles.friendAvatarText}>{friend.username[1]?.toUpperCase() ?? '?'}</Text>
                  </View>
                  <Text style={styles.friendName} numberOfLines={1}>{friend.username}</Text>
                </TouchableOpacity>
                {friend.status === 'pending' && (
                  <View style={styles.pendingPill}>
                    <Ionicons name="lock-closed" size={11} color={Colors.textSecondary} />
                    <Text style={styles.pendingPillText}>Requested</Text>
                  </View>
                )}
                <TouchableOpacity
                  style={styles.removeBtn}
                  onPress={() => handleRemoveFriend(friend.username)}
                  activeOpacity={0.7}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityLabel={friend.status === 'pending' ? `Cancel request to ${friend.username}` : `Unfollow ${friend.username}`}
                >
                  <Ionicons name="close-circle" size={22} color={Colors.textMuted} />
                </TouchableOpacity>
              </View>
            ))
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Followers ({followers.length})</Text>
          {followers.length === 0 ? (
            <Text style={styles.emptySmall}>
              {user?.isPrivate
                ? 'Your account is private: people need your approval to follow you.'
                : 'Nobody follows you yet. Share your @username!'}
            </Text>
          ) : (
            followers.map(f => (
              <View key={f.username} style={styles.friendRow}>
                <TouchableOpacity
                  style={styles.profileLink}
                  onPress={() => openProfile(f.username)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={`View ${f.username}'s profile`}
                >
                  <View style={styles.friendAvatar}>
                    <Text style={styles.friendAvatarText}>{f.username[1]?.toUpperCase() ?? '?'}</Text>
                  </View>
                  <Text style={styles.friendName} numberOfLines={1}>{f.username}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.removeBtn}
                  onPress={() => handleRemoveFollower(f.username)}
                  activeOpacity={0.7}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityLabel={`Remove follower ${f.username}`}
                >
                  <Ionicons name="close-circle" size={22} color={Colors.textMuted} />
                </TouchableOpacity>
              </View>
            ))
          )}
        </View>

        <TouchableOpacity
          style={styles.activityRow}
          onPress={() => setActivityModalVisible(true)}
          activeOpacity={0.8}
        >
          <View style={styles.activityRowIcon}>
            <Ionicons name="pulse" size={20} color={Colors.accent} />
          </View>
          <View style={styles.activityRowContent}>
            <Text style={styles.activityRowTitle}>Activity Feed</Text>
            <Text style={styles.activityRowSubtitle}>
              {combinedActivity.length === 0
                ? 'No activity yet'
                : `${combinedActivity.length} recent events`}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={Colors.textMuted} />
        </TouchableOpacity>
      </ScrollView>

      <Modal
        visible={activityModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setActivityModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, 24) }]}>
            <View style={styles.modalHandle} />
            <View style={styles.modalHeader}>
              <View style={styles.modalHeaderText}>
                <Text style={styles.modalTitle}>Activity Feed</Text>
                <Text style={styles.modalSubtitle}>Your swipes & friends' recent activity</Text>
              </View>
              <TouchableOpacity onPress={() => setActivityModalVisible(false)} hitSlop={8}>
                <Ionicons name="close" size={24} color={Colors.textSecondary} />
              </TouchableOpacity>
            </View>
            {combinedActivity.length === 0 ? (
              <View style={styles.centered}>
                <Ionicons name="pulse-outline" size={40} color={Colors.textMuted} />
                <Text style={styles.emptyText}>No activity yet — start swiping to see your history here.</Text>
              </View>
            ) : (
              <FlatList
                data={combinedActivity}
                keyExtractor={(item, idx) => `${item.item.id}-${item.action}-${idx}`}
                contentContainerStyle={{ padding: 16, paddingBottom: 8 }}
                renderItem={({ item: event }) => (
                  <TouchableOpacity
                    style={styles.activityItem}
                    onPress={() => setSelectedTitle(event.item)}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel={`Details for ${event.item.title}`}
                  >
                    {event.item.posterUrl ? (
                      <Image source={{ uri: event.item.posterUrl }} style={styles.activityPoster} />
                    ) : (
                      <View style={[styles.activityPoster, styles.activityPosterPlaceholder]}>
                        <Ionicons name="film-outline" size={20} color={Colors.textMuted} />
                      </View>
                    )}
                    <View style={styles.activityInfo}>
                      <Text
                        style={styles.activityActor}
                        numberOfLines={1}
                        onPress={event.isMine ? undefined : () => { setActivityModalVisible(false); openProfile(event.actorLabel); }}
                      >{event.actorLabel}</Text>
                      <Text style={styles.activityTitle} numberOfLines={1}>{event.item.title}</Text>
                      <View style={styles.activityMeta}>
                        <View style={[styles.typeBadge, event.action === 'liked' ? styles.typeBadgeLiked : styles.typeBadgeWatched]}>
                          <Text style={styles.typeBadgeText}>{event.action === 'liked' ? '🔖 To Watch' : '✅ Watched'}</Text>
                        </View>
                        {(() => {
                          const r = event as { stars?: number; rating?: Thumbs };
                          return r.stars || r.rating ? <RatingBadge stars={r.stars} rating={r.rating} size={11} /> : null;
                        })()}
                        <View style={[styles.mediaBadge, event.item.type === 'movie' ? styles.mediaBadgeMovie : styles.mediaBadgeTV]}>
                          <Text style={styles.mediaBadgeText}>{event.item.type === 'movie' ? 'Movie' : 'TV'}</Text>
                        </View>
                      </View>
                      <Text style={styles.activityTime}>{relativeTime(event.timestamp)}</Text>
                    </View>
                  </TouchableOpacity>
                )}
              />
            )}
            <MediaDetailModal visible={!!selectedTitle} item={selectedTitle} onClose={() => setSelectedTitle(null)} />
          </View>
        </View>
      </Modal>

    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  header: {
    paddingHorizontal: 20,
    paddingBottom: 12,
    paddingTop: 8,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '800',
    color: Colors.textPrimary,
    letterSpacing: -0.5,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 120,
  },
  section: {
    marginHorizontal: 16,
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.textPrimary,
    marginBottom: 12,
    letterSpacing: 0.2,
  },
  searchIcon: { position: 'absolute', left: 14, zIndex: 1 },
  inputWithIcon: { paddingLeft: 40 },
  searchSpinner: { position: 'absolute', right: 14 },
  matches: { marginTop: 8, borderRadius: 14, backgroundColor: Colors.bgCard, borderWidth: 1, borderColor: Colors.border, overflow: 'hidden' },
  matchRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border,
  },
  matchNameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  matchName: { flexGrow: 0, flexShrink: 1, flexBasis: 'auto' },
  matchSub: { color: Colors.textMuted, fontSize: 12, marginTop: 1 },
  matchBtn: { backgroundColor: Colors.accent, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16 },
  matchBtnDone: { backgroundColor: 'transparent', borderWidth: 1, borderColor: Colors.border },
  matchBtnText: { color: '#000', fontWeight: '800', fontSize: 13 },
  matchBtnTextDone: { color: Colors.textSecondary },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  input: {
    flex: 1,
    backgroundColor: Colors.bgCard,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    color: Colors.textPrimary,
    fontSize: 15,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  errorText: {
    color: Colors.skip,
    fontSize: 13,
    marginTop: 6,
  },
  successText: {
    color: Colors.like,
    fontSize: 13,
    marginTop: 6,
  },
  emptySmall: {
    color: Colors.textMuted,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    paddingVertical: 12,
  },
  profileLink: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 0 },
  friendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.bgCard,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 8,
    gap: 10,
  },
  friendAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(245,197,24,0.15)',
    borderWidth: 1,
    borderColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  friendAvatarText: {
    color: Colors.accent,
    fontWeight: '700',
    fontSize: 16,
  },
  friendName: {
    flex: 1,
    color: Colors.textPrimary,
    fontWeight: '600',
    fontSize: 14,
  },
  pendingPill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14,
    backgroundColor: Colors.bgElevated, borderWidth: 1, borderColor: Colors.border,
  },
  pendingPillText: { color: Colors.textSecondary, fontSize: 12, fontWeight: '600' },
  approveBtn: { backgroundColor: Colors.accent, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 14 },
  approveBtnText: { color: '#000', fontWeight: '800', fontSize: 12 },
  declineBtn: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 14, borderWidth: 1, borderColor: Colors.border },
  declineBtnText: { color: Colors.textSecondary, fontWeight: '700', fontSize: 12 },
  removeBtn: {
    marginLeft: 2,
  },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.bgCard,
    borderRadius: 14,
    padding: 14,
    marginHorizontal: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 12,
  },
  activityRowIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(245,197,24,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityRowContent: {
    flex: 1,
  },
  activityRowTitle: {
    color: Colors.textPrimary,
    fontWeight: '700',
    fontSize: 15,
  },
  activityRowSubtitle: {
    color: Colors.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  activityItem: {
    flexDirection: 'row',
    backgroundColor: Colors.bgCard,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 8,
    gap: 12,
    alignItems: 'center',
  },
  activityPoster: {
    width: 52,
    height: 76,
    borderRadius: 8,
    backgroundColor: Colors.bgElevated,
  },
  activityPosterPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityInfo: {
    flex: 1,
    gap: 4,
  },
  activityActor: {
    color: Colors.accent,
    fontWeight: '700',
    fontSize: 12,
    marginBottom: 1,
  },
  activityTitle: {
    color: Colors.textPrimary,
    fontWeight: '700',
    fontSize: 14,
  },
  activityMeta: {
    flexDirection: 'row',
    gap: 6,
    flexWrap: 'wrap',
  },
  typeBadge: {
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  typeBadgeLiked: {
    backgroundColor: 'rgba(46,204,113,0.15)',
  },
  typeBadgeWatched: {
    backgroundColor: 'rgba(52,152,219,0.15)',
  },
  typeBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  mediaBadge: {
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  mediaBadgeMovie: {
    backgroundColor: 'rgba(155,89,182,0.15)',
  },
  mediaBadgeTV: {
    backgroundColor: 'rgba(230,126,34,0.15)',
  },
  mediaBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  activityTime: {
    color: Colors.textMuted,
    fontSize: 11,
  },
  centered: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  emptyText: {
    color: Colors.textMuted,
    textAlign: 'center',
    fontSize: 14,
    lineHeight: 22,
    marginTop: 12,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: Colors.bgElevated,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '90%',
  },
  modalHandle: {
    width: 40,
    height: 4,
    backgroundColor: Colors.border,
    borderRadius: 2,
    alignSelf: 'center',
    marginTop: 12,
    marginBottom: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  modalHeaderText: {
    flex: 1,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  modalSubtitle: {
    fontSize: 13,
    color: Colors.textSecondary,
    marginTop: 2,
  },
});
