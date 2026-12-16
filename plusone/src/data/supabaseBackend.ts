import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import * as ExpoLinking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { AppState, Platform } from 'react-native';
import type { Backend } from './backend';
import type {
  ChatThread, Friend, FriendPlan, FriendState, Group, Me, Member, MemberStatus, Message, Movie, NearbyTheater, Person, Showtime, ShowtimeDetail, Theater,
} from '../lib/types';
import { formatName } from '../lib/formats';
import { dayRange } from '../lib/time';
import { getMyDevice } from '../lib/deviceKey';
import { open, seal, type DeviceKey, type Envelope } from '../lib/e2eeCore';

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

  // ───────── End-to-end encryption (see lib/e2eeCore.ts) ─────────
  // The server only ever gets `sealed` envelopes; text is encrypted here, per recipient device.
  const LOCKED = '🔒 Can’t be read on this device';
  let registeredFor: string | null = null;
  /** This device's key, published so others can encrypt to it (once per sign-in). */
  const myDevice = async () => {
    const me = await uid();
    if (!me) throw new Error('verification_required');
    const d = await getMyDevice(me);
    if (registeredFor !== me) {
      must(await sb.rpc('register_device_key', { p_device_id: d.deviceId, p_public_key: d.publicKey }));
      registeredFor = me;
    }
    return { me, d };
  };
  /** device id → its owner and public key. */
  const keyCache = new Map<string, { userId: string; publicKey: string }>();
  const remember = (rows: any[]) => rows.forEach((r) => keyCache.set(r.device_id, { userId: r.user_id, publicKey: r.public_key }));
  const devicesOf = async (userIds: string[]): Promise<(DeviceKey & { userId: string })[]> => {
    const rows = must(await sb.from('device_keys').select('device_id, user_id, public_key').in('user_id', userIds)) as any[];
    remember(rows);
    return rows.map((r) => ({ deviceId: r.device_id, publicKey: r.public_key, userId: r.user_id }));
  };
  /** Encrypts for every device of these people (and all of yours, so you can read it elsewhere). */
  const sealFor = async (userIds: string[], text: string) => {
    const { me, d } = await myDevice();
    const to = await devicesOf([...new Set([me, ...userIds])]);
    if (!to.some((k) => k.deviceId === d.deviceId)) to.push({ ...d, userId: me });
    return { me, sealed: seal(text, d, to), reached: new Set(to.map((k) => k.userId)) };
  };
  /** Decrypts rows; a message is only trusted if the sending device belongs to its author. */
  const reveal = async (rows: { sealed: Envelope | null; body: string | null; senderId: string | null }[]) => {
    if (!rows.some((r) => r.sealed)) return rows.map((r) => ({ text: r.body ?? '', locked: false }));
    const { d } = await myDevice();
    const missing = [...new Set(rows.flatMap((r) => (r.sealed?.d && !keyCache.has(r.sealed.d) ? [r.sealed.d] : [])))];
    if (missing.length) remember(must(await sb.from('device_keys').select('device_id, user_id, public_key').in('device_id', missing)) as any[]);
    return rows.map((r) => {
      if (!r.sealed) return { text: r.body ?? '', locked: false };
      const k = keyCache.get(r.sealed.d);
      const text = k && k.userId === r.senderId ? open(r.sealed, d, k.publicKey) : null;
      return text === null ? { text: LOCKED, locked: true } : { text, locked: false };
    });
  };

  const MOVIE = 'id, title, genre, mpaa_rating, runtime_min, poster_url, backdrop_url, is_rerelease, color_a, color_b';
  const THEATER = 'id, chain, name, neighborhood, city, state, tz, ticket_url';
  const SHOWTIME = `id, movie_id, theater_id, starts_at, format, purchase_url, is_sold_out, movie:movies(${MOVIE}), theater:theaters(${THEATER})`;
  const PROFILE = 'id, first_name, last_initial, avatar_color, username';
  // invite_code isn't selectable: members get it from group_invite_code() (see getGroup).
  const GROUP = `id, host_id, visibility, join_mode, capacity, note,
    showtime:showtimes!inner(${SHOWTIME}),
    members:group_members(user_id, status, seat, joined_at, profile:profiles(${PROFILE})),
    invites:group_invites(user_id)`;

  const movie = (r: any): Movie => ({
    id: r.id, title: r.title, genre: r.genre, rating: r.mpaa_rating, runtimeMin: r.runtime_min,
    posterUrl: r.poster_url, backdropUrl: r.backdrop_url, rerelease: r.is_rerelease, colorA: r.color_a, colorB: r.color_b,
  });
  const theater = (r: any): Theater => ({
    id: r.id, chain: r.chain ?? 'amc', name: r.name, neighborhood: r.neighborhood, city: r.city, state: r.state, tz: r.tz, ticketUrl: r.ticket_url,
  });
  const showtime = (r: any): ShowtimeDetail => ({
    id: r.id, movieId: r.movie_id, theaterId: r.theater_id, startsAt: r.starts_at, format: formatName(r.format),
    purchaseUrl: r.purchase_url, soldOut: r.is_sold_out, movie: movie(r.movie), theater: theater(r.theater),
  });
  const person = (p: any): Person => ({
    id: p.id, firstName: p.first_name, lastInitial: p.last_initial, avatarColor: p.avatar_color, moviesSeen: 0,
    username: p.username ?? null,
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
      // TMDB's now-playing list (supabase/movies.sql), in the order it was loaded: most popular first.
      return must(await sb.from('movies').select(MOVIE).eq('in_theaters', true)
        .order('rank', { nullsFirst: false }).order('title')).map(movie);
    },
    async listTheaters() {
      return must(await sb.from('theaters').select(THEATER).order('name')).map(theater);
    },
    async nearbyTheaters(zip, limit = 10, chains): Promise<NearbyTheater[]> {
      const rows = must(await sb.rpc('nearest_theaters', { p_zip: zip.trim(), p_limit: limit, p_chains: chains?.length ? chains : null })) as any[];
      if (!rows.length) throw new Error('unknown_zip');
      const byId = new Map(must(await sb.from('theaters').select(THEATER).in('id', rows.map((r) => r.theater_id)))
        .map((r: any) => [r.id, theater(r)]));
      return rows.filter((r) => byId.has(r.theater_id)).map((r) => ({ theater: byId.get(r.theater_id)!, miles: r.miles }));
    },
    async noteTheaterPick(theaterId) {
      return !!must(await sb.rpc('note_theater_pick', { p_theater_id: theaterId }));
    },
    async getShowtime(id) {
      return showtime(must(await sb.from('showtimes').select(SHOWTIME).eq('id', id).single()));
    },
    async listShowtimes({ movieId, theaterId, theaterIds }) {
      // Times from the sync-showtimes function (source 'provider'), not ones hosts typed.
      const soon = new Date(Date.now() + 5 * 60_000).toISOString();
      let q = sb.from('showtimes').select('id, movie_id, theater_id, starts_at, format, purchase_url, is_sold_out')
        .eq('source', 'provider').gt('starts_at', soon);
      if (movieId) q = q.eq('movie_id', movieId);
      if (theaterId) q = q.eq('theater_id', theaterId);
      if (theaterIds) q = q.in('theater_id', theaterIds);
      return must(await q.order('starts_at').range(0, 1999))
        .map((r: any): Showtime => ({
          id: r.id, movieId: r.movie_id, theaterId: r.theater_id, startsAt: r.starts_at, format: formatName(r.format),
          purchaseUrl: r.purchase_url, soldOut: r.is_sold_out,
        }));
    },

    async listGroups({ showtimeId, movieId, dayKey, excludeMine }) {
      const me = await uid();
      // RLS already limits this to groups you may see: public ones, yours, your friends' private ones.
      let q = sb.from('groups').select(GROUP).is('cancelled_at', null)
        .gt('showtime.starts_at', new Date().toISOString());
      if (showtimeId) q = q.eq('showtime_id', showtimeId);
      if (movieId) q = q.eq('showtime.movie_id', movieId);
      if (dayKey) {
        const [from, to] = dayRange(dayKey);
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
    async pastGroups() {
      const me = await uid();
      if (!me) return [];
      const ids = must(await sb.from('group_members').select('group_id').eq('user_id', me).eq('status', 'approved'))
        .map((r) => r.group_id);
      if (!ids.length) return [];
      const rows = must(await sb.from('groups').select(GROUP).in('id', ids).is('cancelled_at', null)
        .lt('showtime.starts_at', new Date().toISOString()));
      return rows.map((r) => group(r, me)).sort((a, b) => b.showtime.startsAt.localeCompare(a.showtime.startsAt));
    },
    async getGroup(id) {
      const r = must(await sb.from('groups').select(GROUP).eq('id', id).maybeSingle());
      if (!r) throw new Error('group_not_found');
      const g = group(r, await uid());
      if (g.myStatus === 'approved') g.inviteCode = must(await sb.rpc('group_invite_code', { p_group_id: id })) as string | null;
      return g;
    },
    async createGroup(i) {
      return must(await sb.rpc('create_group_at', {
        p_movie_id: i.movieId, p_theater_id: i.theaterId, p_starts_at: i.startsAt, p_capacity: i.capacity,
        p_join_mode: i.joinMode, p_visibility: i.visibility, p_note: i.note,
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
    async myFriendCode() {
      return must(await sb.rpc('my_friend_code')) as string;
    },
    async resetFriendCode() {
      return must(await sb.rpc('reset_friend_code')) as string;
    },
    async previewFriendLink(code) {
      const rows = must(await sb.rpc('preview_friend_link', { p_code: code })) as any[];
      return rows[0] ? { person: person(rows[0]), state: rows[0].friend_state } : null;
    },
    async addFriendByLink(code) {
      return must(await sb.rpc('add_friend_by_link', { p_code: code })) as 'friends';
    },
    async addFriend(userId) {
      return must(await sb.rpc('send_friend_request', { p_user_id: userId })) as FriendState;
    },
    async findUser(username) {
      const rows = must(await sb.rpc('find_user', { p_username: username })) as any[];
      return rows[0] ? { person: person(rows[0]), state: rows[0].friend_state } : null;
    },
    async respondToFriend(userId, accept) {
      must(await sb.rpc('respond_to_friend_request', { p_user_id: userId, p_accept: accept }));
    },
    async removeFriend(userId) {
      must(await sb.rpc('remove_friend', { p_user_id: userId }));
    },

    async listMessages(groupId) {
      const rows = must(await sb.from('messages')
        .select('id, group_id, user_id, kind, body, sealed, created_at, author:profiles(first_name, last_initial)')
        .eq('group_id', groupId).order('created_at', { ascending: false }).limit(200)).reverse() as any[];
      const texts = await reveal(rows.map((r) => ({ sealed: r.sealed, body: r.body, senderId: r.user_id })));
      return rows.map((r, i): Message => ({
        id: String(r.id), groupId: r.group_id, userId: r.user_id, kind: r.kind, body: texts[i].text, locked: texts[i].locked,
        createdAt: r.created_at,
        authorName: r.author ? (r.author.last_initial ? `${r.author.first_name} ${r.author.last_initial}.` : r.author.first_name) : '',
      }));
    },
    async sendMessage(groupId, body) {
      // Encrypted for everyone going right now; people who join later can't read earlier messages.
      const members = must(await sb.from('group_members').select('user_id').eq('group_id', groupId).eq('status', 'approved')) as any[];
      const { me, sealed } = await sealFor(members.map((m) => m.user_id), body.trim());
      must(await sb.from('messages').insert({ group_id: groupId, user_id: me, sealed }));
    },
    subscribeMessages(groupId, onChange) {
      const ch = sb.channel(`messages:${groupId}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `group_id=eq.${groupId}` }, onChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'group_members', filter: `group_id=eq.${groupId}` }, onChange)
        .subscribe();
      return () => { sb.removeChannel(ch); };
    },
    async listChats() {
      const me = await uid();
      if (!me) return [];
      const [dmRows, readRows] = await Promise.all([
        sb.from('direct_messages').select(`sender_id, recipient_id, body, sealed, created_at,
          sender:profiles!direct_messages_sender_id_fkey(${PROFILE}), recipient:profiles!direct_messages_recipient_id_fkey(${PROFILE})`)
          .order('created_at', { ascending: false }).limit(500),
        sb.from('chat_reads').select('thread_id, read_at').eq('kind', 'dm'),
      ]);
      const reads = new Map(must(readRows).map((r: any) => [r.thread_id as string, Date.parse(r.read_at)]));
      // Rows come newest first: the first row per person is that chat's latest message.
      const latest = new Map<string, any>();
      for (const r of must(dmRows) as any[]) {
        const other = r.sender_id === me ? r.recipient_id : r.sender_id;
        if (!latest.has(other)) latest.set(other, r);
      }
      const rows = [...latest.values()];
      const texts = await reveal(rows.map((r) => ({ sealed: r.sealed, body: r.body, senderId: r.sender_id })));
      return rows.map((r, i): ChatThread => {
        const mine = r.sender_id === me;
        const other = mine ? r.recipient_id : r.sender_id;
        const read = reads.get(other);
        return {
          id: other, person: person(mine ? r.recipient : r.sender),
          last: { body: texts[i].text, mine, createdAt: r.created_at },
          unread: !mine && (read === undefined || Date.parse(r.created_at) > read),
        };
      });
    },
    async listDirectMessages(userId) {
      const rows = must(await sb.from('direct_messages')
        .select('id, sender_id, recipient_id, body, sealed, created_at, author:profiles!direct_messages_sender_id_fkey(first_name, last_initial)')
        .or(`sender_id.eq.${userId},recipient_id.eq.${userId}`).order('created_at', { ascending: false }).limit(200)).reverse() as any[];
      const texts = await reveal(rows.map((r) => ({ sealed: r.sealed, body: r.body, senderId: r.sender_id })));
      return rows.map((r, i): Message => ({
        id: String(r.id), groupId: userId, userId: r.sender_id, kind: 'text', body: texts[i].text, locked: texts[i].locked,
        createdAt: r.created_at,
        authorName: r.author ? (r.author.last_initial ? `${r.author.first_name} ${r.author.last_initial}.` : r.author.first_name) : '',
      }));
    },
    async sendDirectMessage(userId, body) {
      const { me, sealed, reached } = await sealFor([userId], body.trim());
      // They have no device key yet (haven't opened this version): they couldn't read it.
      if (!reached.has(userId)) throw new Error('no_keys');
      must(await sb.from('direct_messages').insert({ sender_id: me, recipient_id: userId, sealed }));
    },
    subscribeChats(onChange) {
      // Realtime only delivers rows you may read: messages you sent or received.
      const ch = sb.channel(`chats:${Math.random().toString(36).slice(2)}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'direct_messages' }, onChange)
        .subscribe();
      return () => { sb.removeChannel(ch); };
    },
    async prepareChat() {
      await myDevice();
    },
    async markChatRead(kind, id) {
      must(await sb.rpc('mark_chat_read', { p_kind: kind, p_thread_id: id }));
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
      const meta: any = session.user.user_metadata ?? {};
      const full = String(meta.full_name ?? meta.name ?? '').trim();
      const [gFirst, ...gRest] = full.split(/\s+/);
      return {
        ...person(p),
        email: session.user.email ?? null,
        suggestedName: full ? { first: String(meta.given_name ?? gFirst ?? ''), last: String(meta.family_name ?? gRest.join(' ')) } : null,
        stubsTier: p.amc_stubs_tier,
        topMovieIds: p.top_movie_ids,
      };
    },
    async sendEmailCode(email, create = true, profile?: { first: string; last: string; username: string }) {
      // New accounts carry their name and username; the database applies them when the email is
      // confirmed (0008, apply_signup_profile), by code or by the link in the email.
      const { error } = await sb.auth.signInWithOtp({
        email: email.trim().toLowerCase(),
        options: {
          shouldCreateUser: create,
          emailRedirectTo: Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : undefined,
          data: profile ? { first_name: profile.first, last_name: profile.last, username: profile.username } : undefined,
        },
      });
      if (error) throw new Error(error.message);
    },
    async signInWithGoogle() {
      if (Platform.OS === 'web') {
        // Back to this page; supabase-js reads the session from the URL when it loads.
        const { error } = await sb.auth.signInWithOAuth({
          provider: 'google', options: { redirectTo: window.location.href.split('#')[0], queryParams: { prompt: 'select_account' } },
        });
        if (error) throw new Error(error.message);
        return;
      }
      // Phone: Google in a browser sheet, back to plusone://auth with the session in the URL.
      const redirectTo = ExpoLinking.createURL('/auth');
      const { data, error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo, skipBrowserRedirect: true } });
      if (error) throw new Error(error.message);
      const res = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (res.type !== 'success') throw new Error('google_cancelled');
      const params = new URLSearchParams(res.url.split('#')[1] ?? res.url.split('?')[1] ?? '');
      if (params.get('error_description')) throw new Error(params.get('error_description')!);
      const access_token = params.get('access_token');
      const refresh_token = params.get('refresh_token');
      if (params.get('code')) {
        const { error: e } = await sb.auth.exchangeCodeForSession(params.get('code')!);
        if (e) throw new Error(e.message);
      } else if (access_token && refresh_token) {
        const { error: e } = await sb.auth.setSession({ access_token, refresh_token });
        if (e) throw new Error(e.message);
      } else {
        throw new Error('google_cancelled');
      }
    },
    async confirmEmailCode(email, code) {
      const { error } = await sb.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code, type: 'email' });
      if (error) throw new Error(error.message);
    },
    async usernameAvailable(username) {
      return !!must(await sb.rpc('username_available', { p_username: username }));
    },
    async setProfile(first, last, username) {
      must(await sb.rpc('set_my_profile', { p_first: first, p_last: last, p_username: username }));
    },
    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange((event) => {
        if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') setTimeout(cb, 0);
      });
      return () => data.subscription.unsubscribe();
    },
    async signOut() {
      const { error } = await sb.auth.signOut();
      if (error) throw new Error(error.message);
    },
  };
}
