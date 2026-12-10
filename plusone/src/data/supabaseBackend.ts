import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';
import type { Backend } from './backend';
import type {
  ContactMatch, Friend, FriendPlan, FriendState, Group, Me, Member, MemberStatus, Message, Movie, Person, ShowtimeDetail, Theater,
} from '../lib/types';
import { hashPhone, normalizePhone } from '../lib/phone';
import { nyDayRange } from '../lib/time';

/* eslint-disable @typescript-eslint/no-explicit-any -- rows are mapped into domain types right here.
   Replace with `supabase gen types typescript` output once the project exists. */

export function createSupabaseBackend(url: string, anonKey: string): Backend {
  const sb = createClient(url, anonKey, {
    auth: {
      storage: AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: Platform.OS === 'web',
    },
  });

  // Supabase's recommended RN setup: only refresh tokens while the app is in the foreground.
  if (Platform.OS !== 'web') {
    AppState.addEventListener('change', (s) => (s === 'active' ? sb.auth.startAutoRefresh() : sb.auth.stopAutoRefresh()));
  }

  /** Throws on error; on success the data is present (maybeSingle callers still check for null). */
  const must = <T,>(r: { data: T | null; error: { message: string } | null }): T => {
    if (r.error) throw new Error(r.error.message);
    return r.data as T;
  };
  const uid = async () => (await sb.auth.getSession()).data.session?.user.id ?? null;

  const MOVIE = 'id, title, genre, mpaa_rating, runtime_min, poster_url, backdrop_url, is_rerelease, color_a, color_b';
  const THEATER = 'id, name, neighborhood, ticket_url';
  const SHOWTIME = `id, movie_id, theater_id, starts_at, format, purchase_url, is_sold_out, movie:movies(${MOVIE}), theater:theaters(${THEATER})`;
  const PROFILE = 'id, first_name, last_initial, avatar_color, verification_status';
  // invite_code isn't selectable: members get it from group_invite_code() (see getGroup).
  const GROUP = `id, host_id, visibility, join_mode, capacity, note,
    showtime:showtimes!inner(${SHOWTIME}),
    members:group_members(user_id, status, seat, joined_at, profile:profiles(${PROFILE})),
    invites:group_invites(user_id)`;

  const movie = (r: any): Movie => ({
    id: r.id, title: r.title, genre: r.genre, rating: r.mpaa_rating, runtimeMin: r.runtime_min,
    posterUrl: r.poster_url, backdropUrl: r.backdrop_url, rerelease: r.is_rerelease, colorA: r.color_a, colorB: r.color_b,
  });
  const theater = (r: any): Theater => ({ id: r.id, name: r.name, neighborhood: r.neighborhood, ticketUrl: r.ticket_url });
  const showtime = (r: any): ShowtimeDetail => ({
    id: r.id, movieId: r.movie_id, theaterId: r.theater_id, startsAt: r.starts_at, format: r.format,
    purchaseUrl: r.purchase_url, soldOut: r.is_sold_out, movie: movie(r.movie), theater: theater(r.theater),
  });
  const person = (p: any): Person => ({
    id: p.id, firstName: p.first_name, lastInitial: p.last_initial, avatarColor: p.avatar_color,
    verified: p.verification_status === 'verified', moviesSeen: 0,
  });
  const group = (r: any, me: string | null): Group => {
    const members: Member[] = (r.members as any[])
      .filter((m) => m.status === 'approved' || m.status === 'pending')
      .sort((a, b) => Number(b.user_id === r.host_id) - Number(a.user_id === r.host_id) || a.joined_at.localeCompare(b.joined_at))
      .map((m) => ({ person: person(m.profile), status: m.status as MemberStatus, seat: m.seat }));
    return {
      id: r.id, showtime: showtime(r.showtime), hostId: r.host_id, visibility: r.visibility, joinMode: r.join_mode,
      capacity: r.capacity, note: r.note, inviteCode: null,
      invitedIds: ((r.invites ?? []) as any[]).map((i) => i.user_id).filter((id) => id !== me),
      members, myStatus: (r.members as any[]).find((m) => m.user_id === me)?.status ?? null,
    };
  };
  const byStart = (a: Group, b: Group) => a.showtime.startsAt.localeCompare(b.showtime.startsAt);

  return {
    kind: 'supabase',

    async listMovies() {
      // Only films with an upcoming showtime.
      const rows = must(await sb.from('movies').select(`${MOVIE}, showtimes!inner(id)`)
        .gt('showtimes.starts_at', new Date().toISOString()).limit(1, { referencedTable: 'showtimes' }).order('title'));
      return rows.map(movie);
    },
    async listTheaters() {
      return must(await sb.from('theaters').select(THEATER).order('name')).map(theater);
    },
    async listShowtimes(movieId) {
      const now = new Date();
      const rows = must(await sb.from('showtimes')
        .select('id, movie_id, theater_id, starts_at, format, purchase_url, is_sold_out, groups(id, cancelled_at, group_members(status))')
        .eq('movie_id', movieId)
        .gt('starts_at', now.toISOString())
        .lt('starts_at', new Date(now.getTime() + 6 * 86_400_000).toISOString())
        .order('starts_at'));
      return rows.map((r: any) => {
        const live = (r.groups as any[]).filter((g) => !g.cancelled_at);
        return {
          id: r.id, movieId: r.movie_id, theaterId: r.theater_id, startsAt: r.starts_at, format: r.format,
          purchaseUrl: r.purchase_url, soldOut: r.is_sold_out,
          groupCount: live.length,
          goingCount: live.reduce((n, g) => n + (g.group_members as any[]).filter((m) => m.status === 'approved').length, 0),
        };
      });
    },
    async getShowtime(id) {
      return showtime(must(await sb.from('showtimes').select(SHOWTIME).eq('id', id).single()));
    },

    async listGroups({ showtimeId, dayKey, excludeMine }) {
      const me = await uid();
      let q = sb.from('groups').select(GROUP).is('cancelled_at', null).eq('visibility', 'public')
        .gt('showtime.starts_at', new Date().toISOString());
      if (showtimeId) q = q.eq('showtime_id', showtimeId);
      if (dayKey) {
        const [from, to] = nyDayRange(dayKey);
        q = q.gte('showtime.starts_at', from).lt('showtime.starts_at', to);
      }
      const groups = must(await q.limit(50)).map((r) => group(r, me));
      return (excludeMine ? groups.filter((g) => !g.myStatus) : groups).sort(byStart);
    },
    async myGroups() {
      const me = await uid();
      if (!me) return [];
      const ids = must(await sb.from('group_members').select('group_id').eq('user_id', me).in('status', ['approved', 'pending']))
        .map((r) => r.group_id);
      if (!ids.length) return [];
      const rows = must(await sb.from('groups').select(GROUP).in('id', ids).is('cancelled_at', null)
        .gt('showtime.starts_at', new Date(Date.now() - 3 * 3_600_000).toISOString()));
      return rows.map((r) => group(r, me)).sort(byStart);
    },
    async getGroup(id) {
      const r = must(await sb.from('groups').select(GROUP).eq('id', id).maybeSingle());
      if (!r) throw new Error('group_not_found');
      const g = group(r, await uid());
      if (g.myStatus === 'approved') g.inviteCode = must(await sb.rpc('group_invite_code', { p_group_id: id })) as string | null;
      return g;
    },
    async createGroup(i) {
      return must(await sb.rpc('create_group', {
        p_showtime_id: i.showtimeId, p_capacity: i.capacity, p_join_mode: i.joinMode,
        p_visibility: i.visibility, p_note: i.note,
      })) as string;
    },
    async joinGroup(id, inviteCode) {
      return must(await sb.rpc('join_group', { p_group_id: id, p_invite_code: inviteCode ?? null })) as 'approved' | 'pending';
    },
    async respondToRequest(groupId, userId, approve) {
      must(await sb.rpc('respond_to_request', { p_group_id: groupId, p_user_id: userId, p_approve: approve }));
    },
    async leaveGroup(id) {
      must(await sb.rpc('leave_group', { p_group_id: id }));
    },
    async setSeat(groupId, seat) {
      const me = await uid();
      must(await sb.from('group_members').update({ seat }).eq('group_id', groupId).eq('user_id', me!));
    },
    async previewInvite(code) {
      const rows = must(await sb.rpc('preview_invite', { p_code: code })) as any[];
      if (!rows?.length) return null;
      const r = rows[0];
      return {
        groupId: r.group_id, hostName: r.host_first_name, memberCount: r.member_count, capacity: r.capacity,
        showtime: await this.getShowtime(r.showtime_id),
      };
    },
    async setGroupVisibility(id, visibility) {
      must(await sb.rpc('set_group_visibility', { p_group_id: id, p_visibility: visibility }));
    },
    async inviteFriends(groupId, userIds) {
      must(await sb.rpc('invite_to_group', { p_group_id: groupId, p_user_ids: userIds }));
    },

    async listFriends(): Promise<Friend[]> {
      const me = await uid();
      if (!me) return [];
      const rows = must(await sb.from('friendships').select(`requester_id, status,
        requester:profiles!friendships_requester_id_fkey(${PROFILE}), addressee:profiles!friendships_addressee_id_fkey(${PROFILE})`));
      return rows.map((r: any) => {
        const mine = r.requester_id === me;
        const state: FriendState = r.status === 'accepted' ? 'friends' : mine ? 'outgoing' : 'incoming';
        return { person: person(mine ? r.addressee : r.requester), state };
      });
    },
    async friendPlans(): Promise<FriendPlan[]> {
      const me = await uid();
      if (!me) return [];
      const friendIds = new Set((await this.listFriends()).filter((f) => f.state === 'friends').map((f) => f.person.id));
      if (!friendIds.size) return [];
      const [going, inv] = await Promise.all([
        sb.from('group_members').select('group_id').in('user_id', [...friendIds]).eq('status', 'approved'),
        sb.from('group_invites').select('group_id').eq('user_id', me),
      ]);
      const invitedTo = new Set(must(inv).map((r: any) => r.group_id as string));
      const ids = [...new Set([...must(going).map((r: any) => r.group_id as string), ...invitedTo])];
      if (!ids.length) return [];
      const rows = must(await sb.from('groups').select(GROUP).in('id', ids).is('cancelled_at', null)
        .gt('showtime.starts_at', new Date().toISOString()));
      const plans: FriendPlan[] = [];
      for (const r of rows) {
        const g = group(r, me);
        const approved = g.members.filter((m) => m.status === 'approved').map((m) => m.person);
        // Next to the host if they're your friend, otherwise the first friend going.
        const friend = approved.find((p) => p.id === g.hostId && friendIds.has(p.id)) ?? approved.find((p) => friendIds.has(p.id));
        if (friend) plans.push({ friend, group: g, invitedYou: invitedTo.has(g.id) });
      }
      return plans.sort((a, b) => byStart(a.group, b.group));
    },
    async matchContacts(contacts): Promise<ContactMatch[]> {
      // Hash every number on the device; only hashes are sent, and only matches come back.
      const hashesByContact = await Promise.all(contacts.map(async (c) => {
        const nums = [...new Set(c.phones.map(normalizePhone).filter((n): n is string => !!n))];
        return Promise.all(nums.map(hashPhone));
      }));
      const all = [...new Set(hashesByContact.flat())];
      const found = new Map<string, any>();
      for (let i = 0; i < all.length; i += 2000) {
        const rows = must(await sb.rpc('match_contacts', { p_hashes: all.slice(i, i + 2000) })) as any[];
        for (const r of rows) found.set(r.hash, r);
      }
      return contacts.map((contact, i) => {
        const r = hashesByContact[i].map((h) => found.get(h)).find(Boolean);
        return r ? { contact, person: person(r), state: r.friend_state } : { contact, person: null, state: null };
      });
    },
    async addFriend(userId) {
      return must(await sb.rpc('send_friend_request', { p_user_id: userId })) as FriendState;
    },
    async respondToFriend(userId, accept) {
      must(await sb.rpc('respond_to_friend_request', { p_user_id: userId, p_accept: accept }));
    },
    async removeFriend(userId) {
      must(await sb.rpc('remove_friend', { p_user_id: userId }));
    },

    async listMessages(groupId) {
      const rows = must(await sb.from('messages')
        .select('id, group_id, user_id, kind, body, created_at, author:profiles(first_name, last_initial)')
        .eq('group_id', groupId).order('created_at', { ascending: false }).limit(200));
      return rows.reverse().map((r: any): Message => ({
        id: String(r.id), groupId: r.group_id, userId: r.user_id, kind: r.kind, body: r.body, createdAt: r.created_at,
        authorName: r.author ? (r.author.last_initial ? `${r.author.first_name} ${r.author.last_initial}.` : r.author.first_name) : '',
      }));
    },
    async sendMessage(groupId, body) {
      const me = await uid();
      must(await sb.from('messages').insert({ group_id: groupId, user_id: me, body: body.trim() }));
    },
    subscribeMessages(groupId, onChange) {
      const ch = sb.channel(`messages:${groupId}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `group_id=eq.${groupId}` }, onChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'group_members', filter: `group_id=eq.${groupId}` }, onChange)
        .subscribe();
      return () => { sb.removeChannel(ch); };
    },

    async blockUser(userId) {
      must(await sb.rpc('block_user', { p_user_id: userId }));
    },
    async reportUser({ userId, groupId, reason, details }) {
      must(await sb.from('reports').insert({ reported_user_id: userId, group_id: groupId ?? null, reason, details: details ?? null }));
    },

    async getMe(): Promise<Me | null> {
      const { data: { session } } = await sb.auth.getSession();
      if (!session) return null;
      const p: any = must(await sb.from('profiles')
        .select(`${PROFILE}, amc_stubs_tier, top_movie_ids`).eq('id', session.user.id).single());
      return {
        ...person(p),
        phoneVerified: !!session.user.phone_confirmed_at,
        verificationStatus: p.verification_status,
        stubsTier: p.amc_stubs_tier,
        topMovieIds: p.top_movie_ids,
      };
    },
    async sendPhoneCode(phone) {
      must(await sb.auth.signInWithOtp({ phone }));
    },
    async confirmPhoneCode(phone, code) {
      must(await sb.auth.verifyOtp({ phone, token: code, type: 'sms' }));
    },
    async startIdCheck() {
      const { data, error } = await sb.functions.invoke<{ url: string }>('persona-start');
      if (error || !data) throw new Error(error?.message ?? 'id_check_failed');
      return { url: data.url };
    },
  };
}
