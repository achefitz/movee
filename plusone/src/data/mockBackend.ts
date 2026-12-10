// In-memory backend with the prototype's sample films and people, so the app runs with no keys.
// It follows the same rules as the SQL functions (verified to join, capacity, one group per showtime).
import type { Backend } from './backend';
import type {
  Group, Me, MemberStatus, Message, Movie, NewGroupInput, Person, Showtime, ShowtimeDetail, Theater,
} from '../lib/types';
import { nyDayKey, nyWallTime, upcomingDays } from '../lib/time';
import nowPlaying from './tmdb-now-playing.json';

const ME = 'me';
const wait = (ms = 120) => new Promise((r) => setTimeout(r, ms));
const fail = (code: string) => { throw new Error(code); };

// Placeholder films, used only if the TMDB snapshot is empty.
const SAMPLE_MOVIES: Movie[] = [
  { id: 'm1', title: 'Harbor Lights', genre: 'Drama', rating: 'R', runtimeMin: 124, posterUrl: null, colorA: '#1f3b73', colorB: '#f08a5d', backdropUrl: null },
  { id: 'm2', title: 'Orbit Nine', genre: 'Sci-fi', rating: 'PG-13', runtimeMin: 141, posterUrl: null, colorA: '#0d0d2b', colorB: '#5b6cff', backdropUrl: null },
  { id: 'm3', title: 'The Quiet Field', genre: 'Indie', rating: 'R', runtimeMin: 98, posterUrl: null, colorA: '#2f4a2b', colorB: '#d8c36a', backdropUrl: null },
  { id: 'm4', title: 'Night Shift', genre: 'Thriller', rating: 'R', runtimeMin: 112, posterUrl: null, colorA: '#3a0f1e', colorB: '#ff4f6d', backdropUrl: null },
  { id: 'm5', title: 'Paper Moons', genre: 'Animation', rating: 'PG', runtimeMin: 95, posterUrl: null, colorA: '#2b1a4a', colorB: '#ffb3c7', backdropUrl: null },
  { id: 'm6', title: 'Last Call at Lulu’s', genre: 'Comedy', rating: 'R', runtimeMin: 104, posterUrl: null, colorA: '#43260e', colorB: '#ffcf5c', backdropUrl: null },
];

/** Films really in US theaters now (TMDB snapshot, see scripts/fetch-tmdb.mjs); showtimes below are still sample data. */
export const usingTmdb = nowPlaying.movies.length > 0;
const movies: Movie[] = usingTmdb ? (nowPlaying.movies as Movie[]) : SAMPLE_MOVIES;
/** The i-th film, so the seeded groups work with whichever list is loaded. */
const M = (i: number) => movies[i % movies.length].id;

const amc = (slug: string) => `https://www.amctheatres.com/movie-theatres/new-york-city/${slug}`;
const theaters: Theater[] = [
  { id: 't1', name: 'AMC Lincoln Square 13', neighborhood: 'Upper West Side · 1.2 mi', ticketUrl: amc('amc-lincoln-square-13') },
  { id: 't2', name: 'AMC Empire 25', neighborhood: 'Times Square · 1.9 mi', ticketUrl: amc('amc-empire-25') },
  { id: 't3', name: 'AMC 34th Street 14', neighborhood: 'Herald Square · 2.4 mi', ticketUrl: amc('amc-34th-street-14') },
  { id: 't4', name: 'AMC Kips Bay 15', neighborhood: 'Kips Bay · 3.1 mi', ticketUrl: amc('amc-kips-bay-15') },
];

const person = (id: string, first: string, last: string, avatarColor: string, moviesSeen: number): Person =>
  ({ id, firstName: first, lastInitial: last, avatarColor, verified: true, moviesSeen });
const people: Record<string, Person> = Object.fromEntries([
  person('maya', 'Maya', 'R', '#7fd1ff', 14), person('dev', 'Dev', 'P', '#b9f27c', 9), person('sam', 'Sam', 'K', '#ffd36b', 22),
  person('lena', 'Lena', 'T', '#d4a5ff', 6), person('omar', 'Omar', 'F', '#ffa98a', 11), person('jo', 'Jo', 'W', '#8affd2', 3),
  person('nina', 'Nina', 'B', '#ff9ccf', 17), person('theo', 'Theo', 'M', '#a5b4ff', 8),
].map((p) => [p.id, p]));

const me: Me = {
  id: ME, firstName: 'Alex', lastInitial: 'C', avatarColor: '#ff6a4d', verified: false, moviesSeen: 0,
  phoneVerified: false, verificationStatus: 'unverified', stubsTier: 'a_list', topMovieIds: movies.slice(0, 4).map((m) => m.id),
};
people[ME] = me;

// Showtimes: 4:30pm, 7:15pm, 9:45pm New York time, five days, every film everywhere.
const TIMES: [number, number][] = [[16, 30], [19, 15], [21, 45]];
const dayKeys = upcomingDays(5).map((d) => d.key);
const showtimes: Showtime[] = [];
for (const [di, key] of dayKeys.entries()) for (const mv of movies) for (const th of theaters) for (const [h, m] of TIMES) {
  showtimes.push({
    id: `${mv.id}-${th.id}-${di}-${h}${m}`, movieId: mv.id, theaterId: th.id,
    startsAt: nyWallTime(key, h, m).toISOString(),
    format: mv.id === M(0) && th.id === 't2' ? 'IMAX' : 'Standard',
    purchaseUrl: th.ticketUrl, soldOut: false,
  });
}
// Pick a showtime for a group; prefer one that hasn't started so the demo always has live groups tonight.
function slot(mv: string, th: string, day: number, timeIdx: number) {
  const [h, m] = TIMES[timeIdx];
  const st = showtimes.find((s) => s.id === `${mv}-${th}-${day}-${h}${m}`)!;
  if (new Date(st.startsAt) > new Date()) return st.id;
  return showtimes.find((s) => s.movieId === mv && s.theaterId === th && new Date(s.startsAt) > new Date())!.id;
}

type Row = {
  id: string; showtimeId: string; hostId: string; visibility: Group['visibility']; joinMode: Group['joinMode'];
  capacity: number; tags: string[]; note: string | null; inviteCode: string | null; cancelled: boolean;
  members: { userId: string; status: MemberStatus; seat: string | null; at: number }[];
};
const mem = (ids: string[], seats: Record<string, string> = {}) =>
  ids.map((userId, i) => ({ userId, status: 'approved' as MemberStatus, seat: seats[userId] ?? null, at: i }));
const groups: Row[] = [
  { id: 'g1', showtimeId: slot(M(6), 't1', 0, 1), hostId: 'maya', visibility: 'public', joinMode: 'open', capacity: 6, tags: ['Quiet during film', 'Drinks after'], note: null, inviteCode: null, cancelled: false, members: mem(['maya', 'dev', 'lena'], { maya: 'G8', dev: 'G9' }) },
  { id: 'g2', showtimeId: slot(M(0), 't2', 0, 2), hostId: 'sam', visibility: 'public', joinMode: 'open', capacity: 8, tags: ['IMAX', 'First-timers welcome'], note: null, inviteCode: null, cancelled: false, members: mem(['sam', 'omar', 'jo', 'nina', 'theo'], { sam: 'J12' }) },
  { id: 'g3', showtimeId: slot(M(1), 't4', 1, 1), hostId: 'nina', visibility: 'public', joinMode: 'approval', capacity: 4, tags: ['Women only', 'Dinner before'], note: null, inviteCode: null, cancelled: false, members: mem(['nina']) },
  { id: 'g4', showtimeId: slot(M(3), 't3', 0, 2), hostId: 'omar', visibility: 'public', joinMode: 'open', capacity: 5, tags: ['A-List members'], note: null, inviteCode: null, cancelled: false, members: mem(['omar', 'theo']) },
  { id: 'g5', showtimeId: slot(M(6), 't2', 2, 0), hostId: 'jo', visibility: 'public', joinMode: 'open', capacity: 6, tags: ['Talk about it after'], note: null, inviteCode: null, cancelled: false, members: mem(['jo', 'lena']) },
];

let msgSeq = 0;
const messages: Message[] = [];
const say = (groupId: string, userId: string | null, body: string, kind: Message['kind'] = 'text') =>
  messages.push({
    id: String(++msgSeq), groupId, userId, kind, body, createdAt: new Date().toISOString(),
    authorName: userId ? display(people[userId]) : '',
  });
const display = (p: Person) => (p.lastInitial ? `${p.firstName} ${p.lastInitial}.` : p.firstName);
say('g1', 'maya', 'Meeting by concessions at 7:00!');
say('g1', 'dev', 'I grabbed G9 next to Maya');
say('g2', 'sam', 'IMAX row J if you can');
say('g4', 'omar', 'Anyone want to grab a drink after?');

const blocked = new Set<string>();
const listeners = new Map<string, Set<() => void>>();
const notify = (groupId: string) => listeners.get(groupId)?.forEach((f) => f());

const showtimeDetail = (id: string): ShowtimeDetail => {
  const s = showtimes.find((x) => x.id === id) ?? fail('showtime_unavailable');
  return { ...s, movie: movies.find((m) => m.id === s.movieId)!, theater: theaters.find((t) => t.id === s.theaterId)! };
};
const myStatus = (g: Row) => g.members.find((m) => m.userId === ME)?.status ?? null;
const approvedCount = (g: Row) => g.members.filter((m) => m.status === 'approved').length;
const visible = (g: Row) => !g.cancelled && (g.visibility === 'public' || ['approved', 'pending'].includes(myStatus(g) ?? ''));
const upcoming = (g: Row) => new Date(showtimeDetail(g.showtimeId).startsAt) > new Date();

function toGroup(g: Row): Group {
  const isHost = g.hostId === ME;
  const ordered = [...g.members]
    .filter((m) => m.status === 'approved' || (m.status === 'pending' && (isHost || m.userId === ME)))
    .sort((a, b) => Number(b.userId === g.hostId) - Number(a.userId === g.hostId) || a.at - b.at);
  return {
    id: g.id, showtime: showtimeDetail(g.showtimeId), hostId: g.hostId, visibility: g.visibility, joinMode: g.joinMode,
    capacity: g.capacity, tags: g.tags, note: g.note, inviteCode: myStatus(g) === 'approved' ? g.inviteCode : null,
    members: ordered.map((m) => ({ person: people[m.userId], status: m.status, seat: m.seat })),
    myStatus: myStatus(g),
  };
}
const requireVerified = () => { if (me.verificationStatus !== 'verified') fail('verification_required'); };
const inGroupFor = (showtimeId: string) =>
  groups.some((g) => !g.cancelled && g.showtimeId === showtimeId && ['approved', 'pending'].includes(myStatus(g) ?? ''));

export const mockBackend: Backend = {
  kind: 'mock',

  async listMovies() { await wait(); return movies; },
  async listTheaters() { await wait(); return theaters; },
  async listShowtimes(movieId) {
    await wait();
    return showtimes.filter((s) => s.movieId === movieId && new Date(s.startsAt) > new Date()).map((s) => {
      const gs = groups.filter((g) => g.showtimeId === s.id && visible(g));
      return { ...s, groupCount: gs.length, goingCount: gs.reduce((a, g) => a + approvedCount(g), 0) };
    });
  },
  async getShowtime(id) { await wait(); return showtimeDetail(id); },

  async listGroups({ showtimeId, dayKey, excludeMine }) {
    await wait();
    return groups
      .filter((g) => visible(g) && upcoming(g))
      .filter((g) => !showtimeId || g.showtimeId === showtimeId)
      .filter((g) => !dayKey || nyDayKey(showtimeDetail(g.showtimeId).startsAt) === dayKey)
      .filter((g) => !excludeMine || !myStatus(g))
      .map(toGroup)
      .sort((a, b) => a.showtime.startsAt.localeCompare(b.showtime.startsAt));
  },
  async myGroups() {
    await wait();
    return groups.filter((g) => visible(g) && myStatus(g)).map(toGroup)
      .sort((a, b) => a.showtime.startsAt.localeCompare(b.showtime.startsAt));
  },
  async getGroup(id) {
    await wait();
    const g = groups.find((x) => x.id === id);
    if (!g || !visible(g)) fail('group_not_found');
    return toGroup(g!);
  },
  async createGroup(input: NewGroupInput) {
    await wait();
    requireVerified();
    if (inGroupFor(input.showtimeId)) fail('already_in_group_for_showtime');
    const id = `g${Date.now()}`;
    groups.push({
      id, showtimeId: input.showtimeId, hostId: ME, visibility: input.visibility, joinMode: input.joinMode,
      capacity: input.capacity, tags: input.tags, note: input.note.trim() || null,
      inviteCode: input.visibility === 'private' ? Math.random().toString(16).slice(2, 14) : null,
      cancelled: false, members: [{ userId: ME, status: 'approved', seat: null, at: Date.now() }],
    });
    if (input.note.trim()) say(id, ME, input.note.trim());
    return id;
  },
  async joinGroup(id, inviteCode) {
    await wait(200);
    requireVerified();
    const g = groups.find((x) => x.id === id && !x.cancelled) ?? fail('group_not_found');
    if (g.visibility === 'private' && g.inviteCode !== inviteCode) fail('group_not_found');
    const existing = myStatus(g);
    if (existing === 'approved' || existing === 'pending') return existing;
    if (existing === 'declined' || existing === 'removed') fail('cannot_join');
    if (g.members.some((m) => m.status === 'approved' && blocked.has(m.userId))) fail('cannot_join');
    if (inGroupFor(g.showtimeId)) fail('already_in_group_for_showtime');
    if (approvedCount(g) >= g.capacity) fail('group_full');
    const status = g.joinMode === 'open' ? 'approved' : 'pending';
    g.members = g.members.filter((m) => m.userId !== ME);
    g.members.push({ userId: ME, status, seat: null, at: Date.now() });
    if (status === 'approved') { say(id, ME, 'Alex joined the group', 'system'); notify(id); }
    return status;
  },
  async respondToRequest(groupId, userId, approve) {
    await wait();
    const g = groups.find((x) => x.id === groupId)!;
    if (g.hostId !== ME) fail('not_host');
    const m = g.members.find((x) => x.userId === userId && x.status === 'pending');
    if (!m) return;
    if (approve && approvedCount(g) >= g.capacity) fail('group_full');
    m.status = approve ? 'approved' : 'declined';
  },
  async leaveGroup(id) {
    await wait();
    const g = groups.find((x) => x.id === id)!;
    const m = g.members.find((x) => x.userId === ME && ['approved', 'pending'].includes(x.status));
    if (!m) return;
    m.status = 'left'; m.seat = null;
    say(id, ME, 'Alex left the group', 'system');
    if (g.hostId === ME) {
      const next = g.members.filter((x) => x.status === 'approved').sort((a, b) => a.at - b.at)[0];
      if (next) g.hostId = next.userId; else g.cancelled = true;
    }
    notify(id);
  },
  async setSeat(groupId, seat) {
    await wait();
    const m = groups.find((x) => x.id === groupId)?.members.find((x) => x.userId === ME && x.status === 'approved');
    if (!m) fail('not_member');
    m!.seat = seat;
  },
  async previewInvite(code) {
    await wait();
    const g = groups.find((x) => x.inviteCode === code && !x.cancelled);
    if (!g) return null;
    return { groupId: g.id, showtime: showtimeDetail(g.showtimeId), hostName: display(people[g.hostId]), memberCount: approvedCount(g), capacity: g.capacity };
  },

  async listMessages(groupId) {
    await wait(60);
    const g = groups.find((x) => x.id === groupId);
    if (!g || myStatus(g) !== 'approved') return [];
    return messages.filter((m) => m.groupId === groupId && !(m.userId && blocked.has(m.userId)));
  },
  async sendMessage(groupId, body) {
    await wait(60);
    requireVerified();
    say(groupId, ME, body.trim());
    notify(groupId);
    // A little life in the demo: the host answers the first message you send.
    const g = groups.find((x) => x.id === groupId)!;
    const mine = messages.filter((m) => m.groupId === groupId && m.userId === ME && m.kind === 'text');
    if (mine.length === 1 && g.hostId !== ME && !blocked.has(g.hostId)) {
      setTimeout(() => { say(groupId, g.hostId, 'Welcome! See you in the lobby 🍿'); notify(groupId); }, 1500);
    }
  },
  subscribeMessages(groupId, onChange) {
    const set = listeners.get(groupId) ?? new Set();
    set.add(onChange);
    listeners.set(groupId, set);
    return () => set.delete(onChange);
  },

  async blockUser(userId) { await wait(); blocked.add(userId); },
  async reportUser() { await wait(); },

  async getMe() { await wait(60); return { ...me }; },
  async sendPhoneCode(phone) {
    await wait(400);
    if (phone.replace(/\D/g, '').length < 10) fail('invalid_phone');
  },
  async confirmPhoneCode(_phone, code) {
    await wait(400);
    if (!/^\d{6}$/.test(code)) fail('invalid_code');
    me.phoneVerified = true;
  },
  async startIdCheck() {
    await wait(300);
    me.verificationStatus = 'pending';
    // Simulates Persona's webhook arriving a moment later.
    setTimeout(() => { me.verificationStatus = 'verified'; me.verified = true; }, 2500);
    return { url: null };
  },
};
