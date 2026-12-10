// Every Backend method the app calls (src/data/backend.ts), as SQL run under the caller's role
// (server/db.ts asUser). Rows are mapped into the app's types here, so the client just passes
// results through. Auth (sign up / in / out) is in auth.ts.
import type {
  Friend, FriendLinkPreview, FriendPlan, FriendState, Group, Me, Member, MemberStatus, Message, Movie, Person,
  ShowtimeDetail, Theater,
} from '../src/lib/types.ts';
import { nyDayRange } from '../src/lib/time.ts';
import type { Query } from './db.ts';
import { emailFor, UserError } from './auth.ts';

/* eslint-disable @typescript-eslint/no-explicit-any -- rows are mapped into domain types right here. */

const SHOWTIME_COLS = `s.id as s_id, s.movie_id, s.theater_id, s.starts_at, s.format, s.purchase_url, s.is_sold_out,
  m.title, m.genre, m.mpaa_rating, m.runtime_min, m.poster_url, m.backdrop_url, m.is_rerelease, m.color_a, m.color_b,
  t.name as t_name, t.neighborhood, t.ticket_url`;
const SHOWTIME_FROM = `public.showtimes s join public.movies m on m.id = s.movie_id join public.theaters t on t.id = s.theater_id`;
const GROUP_SQL = `select g.id, g.host_id, g.visibility, g.join_mode, g.capacity, g.note, ${SHOWTIME_COLS}
  from public.groups g join ${SHOWTIME_FROM} on s.id = g.showtime_id`;

const movie = (r: any): Movie => ({
  id: r.id, title: r.title, genre: r.genre, rating: r.mpaa_rating, runtimeMin: r.runtime_min,
  posterUrl: r.poster_url, backdropUrl: r.backdrop_url, rerelease: r.is_rerelease, colorA: r.color_a, colorB: r.color_b,
});
const theater = (r: any): Theater => ({ id: r.id, name: r.name, neighborhood: r.neighborhood, ticketUrl: r.ticket_url });
const showtime = (r: any): ShowtimeDetail => ({
  id: r.s_id, movieId: r.movie_id, theaterId: r.theater_id, startsAt: r.starts_at, format: r.format,
  purchaseUrl: r.purchase_url, soldOut: r.is_sold_out,
  movie: movie({ ...r, id: r.movie_id }),
  theater: theater({ id: r.theater_id, name: r.t_name, neighborhood: r.neighborhood, ticket_url: r.ticket_url }),
});
const person = (p: any): Person => ({
  id: p.id, firstName: p.first_name, lastInitial: p.last_initial, avatarColor: p.avatar_color, moviesSeen: 0,
});
const byStart = (a: Group, b: Group) => a.showtime.startsAt.localeCompare(b.showtime.startsAt);

/** Group rows plus their members and invites (each still limited by RLS). */
async function groups(q: Query, uid: string | null, where: string, params: unknown[], tail = 'order by s.starts_at limit 50'): Promise<Group[]> {
  const rows = await q(`${GROUP_SQL} where ${where} ${tail}`, params);
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const [members, invites] = uid ? await Promise.all([
    q(`select gm.group_id, gm.user_id, gm.status, gm.seat, gm.joined_at, p.id, p.first_name, p.last_initial, p.avatar_color
         from public.group_members gm join public.profiles p on p.id = gm.user_id
        where gm.group_id = any($1::uuid[])`, [ids]),
    q('select group_id, user_id from public.group_invites where group_id = any($1::uuid[])', [ids]),
  ]) : [[], []];
  return rows.map((r): Group => {
    const mine = members.filter((m) => m.group_id === r.id);
    const shown: Member[] = mine
      .filter((m) => m.status === 'approved' || m.status === 'pending')
      .sort((a, b) => Number(b.user_id === r.host_id) - Number(a.user_id === r.host_id) || a.joined_at.localeCompare(b.joined_at))
      .map((m) => ({ person: person(m), status: m.status as MemberStatus, seat: m.seat }));
    return {
      id: r.id, showtime: showtime(r), hostId: r.host_id, visibility: r.visibility, joinMode: r.join_mode,
      capacity: r.capacity, note: r.note, inviteCode: null,
      invitedIds: invites.filter((i) => i.group_id === r.id && i.user_id !== uid).map((i) => i.user_id),
      members: shown, myStatus: mine.find((m) => m.user_id === uid)?.status ?? null,
    };
  });
}

async function listFriends(q: Query, uid: string | null): Promise<Friend[]> {
  if (!uid) return [];
  const rows = await q(`select f.requester_id, f.status, p.id, p.first_name, p.last_initial, p.avatar_color
      from public.friendships f
      join public.profiles p on p.id = case when f.requester_id = $1 then f.addressee_id else f.requester_id end`, [uid]);
  return rows.map((r) => {
    const state: FriendState = r.status === 'accepted' ? 'friends' : r.requester_id === uid ? 'outgoing' : 'incoming';
    return { person: person(r), state };
  });
}

type Handler = (q: Query, uid: string | null, ...args: any[]) => Promise<unknown>;
const needUser = (uid: string | null) => { if (!uid) throw new UserError('verification_required', 401); return uid; };

export const handlers: Record<string, Handler> = {
  async listMovies(q) {
    // TMDB's now-playing list (db/movies.sql), most popular first.
    return (await q(`select * from public.movies where in_theaters order by rank nulls last, title`)).map(movie);
  },
  async listTheaters(q) {
    return (await q('select * from public.theaters order by name')).map(theater);
  },
  async getShowtime(q, _uid, id: string) {
    const r = (await q(`select ${SHOWTIME_COLS} from ${SHOWTIME_FROM} where s.id = $1`, [id]))[0];
    if (!r) throw new UserError('showtime_unavailable', 404);
    return showtime(r);
  },

  async listGroups(q, uid, f: { showtimeId?: string; movieId?: string; dayKey?: string; excludeMine?: boolean } = {}) {
    // RLS already limits this to groups you may see: public ones, yours, your friends' private ones.
    const where = ['g.cancelled_at is null', 's.starts_at > now()'];
    const params: unknown[] = [];
    const add = (sql: string, v: unknown) => { params.push(v); where.push(sql.replace('?', `$${params.length}`)); };
    if (f.showtimeId) add('g.showtime_id = ?', f.showtimeId);
    if (f.movieId) add('s.movie_id = ?', f.movieId);
    if (f.dayKey) {
      const [from, to] = nyDayRange(f.dayKey);
      add('s.starts_at >= ?', from);
      add('s.starts_at < ?', to);
    }
    const list = await groups(q, uid, where.join(' and '), params);
    return (f.excludeMine ? list.filter((g) => !g.myStatus) : list).sort(byStart);
  },
  async myGroups(q, uid) {
    if (!uid) return [];
    return (await groups(q, uid, `g.cancelled_at is null and s.starts_at > now() - interval '3 hours'
      and g.id in (select group_id from public.group_members where user_id = $1 and status in ('approved', 'pending'))`,
    [uid], 'order by s.starts_at')).sort(byStart);
  },
  async getGroup(q, uid, id: string) {
    const g = (await groups(q, uid, 'g.id = $1', [id], ''))[0];
    if (!g) throw new UserError('group_not_found', 404);
    if (g.myStatus === 'approved') g.inviteCode = (await q('select public.group_invite_code($1) as c', [id]))[0].c;
    return g;
  },
  async createGroup(q, _uid, i: any) {
    return (await q(`select public.create_group_at($1, $2, $3::timestamptz, $4::int, $5::public.join_mode,
        $6::public.group_visibility, $7) as id`,
    [i.movieId, i.theaterId, i.startsAt, i.capacity, i.joinMode, i.visibility, i.note ?? '']))[0].id;
  },
  async joinGroup(q, _uid, id: string, inviteCode?: string) {
    return (await q('select public.join_group($1, $2)::text as s', [id, inviteCode ?? null]))[0].s;
  },
  async respondToRequest(q, _uid, groupId: string, userId: string, approve: boolean) {
    await q('select public.respond_to_request($1, $2, $3)', [groupId, userId, !!approve]);
  },
  async leaveGroup(q, _uid, id: string) {
    await q('select public.leave_group($1)', [id]);
  },
  async setSeat(q, uid, groupId: string, seat: string | null) {
    await q('update public.group_members set seat = $2 where group_id = $1 and user_id = $3', [groupId, seat, needUser(uid)]);
  },
  async previewInvite(q, uid, code: string) {
    const r = (await q('select * from public.preview_invite($1)', [code]))[0];
    if (!r) return null;
    return {
      groupId: r.group_id, hostName: r.host_first_name, memberCount: r.member_count, capacity: r.capacity,
      showtime: await handlers.getShowtime(q, uid, r.showtime_id),
    };
  },
  async setGroupVisibility(q, _uid, id: string, visibility: string) {
    await q('select public.set_group_visibility($1, $2::public.group_visibility)', [id, visibility]);
  },
  async inviteFriends(q, _uid, groupId: string, userIds: string[]) {
    await q('select public.invite_to_group($1, $2::uuid[])', [groupId, userIds]);
  },

  listFriends: (q, uid) => listFriends(q, uid),
  async friendPlans(q, uid): Promise<FriendPlan[]> {
    if (!uid) return [];
    const friendIds = new Set((await listFriends(q, uid)).filter((f) => f.state === 'friends').map((f) => f.person.id));
    if (!friendIds.size) return [];
    const invitedTo = new Set((await q('select group_id from public.group_invites where user_id = $1', [uid])).map((r) => r.group_id));
    const going = await q(`select group_id from public.group_members where user_id = any($1::uuid[]) and status = 'approved'`, [[...friendIds]]);
    const ids = [...new Set([...going.map((r) => r.group_id), ...invitedTo])];
    if (!ids.length) return [];
    const plans: FriendPlan[] = [];
    for (const g of await groups(q, uid, 'g.id = any($1::uuid[]) and g.cancelled_at is null and s.starts_at > now()', [ids], '')) {
      const approved = g.members.filter((m) => m.status === 'approved').map((m) => m.person);
      // Next to the host if they're your friend, otherwise the first friend going.
      const friend = approved.find((p) => p.id === g.hostId && friendIds.has(p.id)) ?? approved.find((p) => friendIds.has(p.id));
      if (friend) plans.push({ friend, group: g, invitedYou: invitedTo.has(g.id) });
    }
    return plans.sort((a, b) => byStart(a.group, b.group));
  },
  async myFriendCode(q) {
    return (await q('select public.my_friend_code() as c'))[0].c;
  },
  async resetFriendCode(q) {
    return (await q('select public.reset_friend_code() as c'))[0].c;
  },
  async previewFriendLink(q, _uid, code: string): Promise<FriendLinkPreview | null> {
    const r = (await q('select * from public.preview_friend_link($1)', [code]))[0];
    return r ? { person: person(r), state: r.friend_state } : null;
  },
  async addFriendByLink(q, _uid, code: string) {
    return (await q('select public.add_friend_by_link($1) as s', [code]))[0].s;
  },
  async addFriend(q, _uid, userId: string) {
    return (await q('select public.send_friend_request($1) as s', [userId]))[0].s;
  },
  async respondToFriend(q, _uid, userId: string, accept: boolean) {
    await q('select public.respond_to_friend_request($1, $2)', [userId, !!accept]);
  },
  async removeFriend(q, _uid, userId: string) {
    await q('select public.remove_friend($1)', [userId]);
  },

  async listMessages(q, uid, groupId: string): Promise<Message[]> {
    if (!uid) return [];
    const rows = await q(`select m.id, m.group_id, m.user_id, m.kind, m.body, m.created_at, p.first_name, p.last_initial
        from public.messages m left join public.profiles p on p.id = m.user_id
       where m.group_id = $1 order by m.created_at desc limit 200`, [groupId]);
    return rows.reverse().map((r) => ({
      id: String(r.id), groupId: r.group_id, userId: r.user_id, kind: r.kind, body: r.body, createdAt: r.created_at,
      authorName: r.first_name ? (r.last_initial ? `${r.first_name} ${r.last_initial}.` : r.first_name) : '',
    }));
  },
  async sendMessage(q, uid, groupId: string, body: string) {
    await q('insert into public.messages (group_id, user_id, body) values ($1, $2, $3)', [groupId, needUser(uid), String(body ?? '').trim()]);
  },

  async blockUser(q, _uid, userId: string) {
    await q('select public.block_user($1)', [userId]);
  },
  async reportUser(q, uid, i: any) {
    await q(`insert into public.reports (reporter_id, reported_user_id, group_id, reason, details)
      values ($1, $2, $3, $4::public.report_reason, $5)`, [needUser(uid), i.userId, i.groupId ?? null, i.reason, i.details ?? null]);
  },

  async getMe(q, uid): Promise<Me | null> {
    if (!uid) return null;
    const p = (await q('select * from public.profiles where id = $1', [uid]))[0];
    if (!p) return null;
    return { ...person(p), email: await emailFor(uid), stubsTier: p.amc_stubs_tier, topMovieIds: p.top_movie_ids };
  },
  async setName(q, _uid, first: string, last: string) {
    await q('select public.set_my_name($1, $2)', [first, last ?? '']);
  },
};
