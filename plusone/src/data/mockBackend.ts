// In-memory backend with the prototype's sample films and people, so the app runs with no keys.
// It follows the same rules as the SQL functions (an account to join, capacity, one group per showtime).
import type { Backend } from './backend';
import type {
  ChatThread, FriendState, Group, Me, MemberStatus, Message, Movie, NearbyTheater, NewGroupInput, Person, Showtime, ShowtimeDetail, Theater,
} from '../lib/types';
import { hasAccount, normalizeUsername, USERNAME_RE } from '../lib/types';
import { dayKey, showDayKey, upcomingDays, wallTime } from '../lib/time';

// The demo's theaters are all in New York.
const NY = 'America/New_York';
const nyDayKey = (d: Date | string) => dayKey(d, NY);
const nyWallTime = (key: string, h: number, m: number) => wallTime(key, h, m, NY);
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
// The demo treats every ZIP as Manhattan: these theaters, at these distances.
const theaters: Theater[] = [
  { id: 't1', chain: 'amc', name: 'AMC Lincoln Square 13', neighborhood: 'Upper West Side', city: 'New York', state: 'NY', tz: 'America/New_York', ticketUrl: amc('amc-lincoln-square-13') },
  { id: 't2', chain: 'amc', name: 'AMC Empire 25', neighborhood: 'Times Square', city: 'New York', state: 'NY', tz: 'America/New_York', ticketUrl: amc('amc-empire-25') },
  { id: 't3', chain: 'amc', name: 'AMC 34th Street 14', neighborhood: 'Herald Square', city: 'New York', state: 'NY', tz: 'America/New_York', ticketUrl: amc('amc-34th-street-14') },
  { id: 't4', chain: 'amc', name: 'AMC Kips Bay 15', neighborhood: 'Kips Bay', city: 'New York', state: 'NY', tz: 'America/New_York', ticketUrl: amc('amc-kips-bay-15') },
  { id: 't5', chain: 'amc', name: 'AMC 84th Street 6', neighborhood: 'Upper West Side', city: 'New York', state: 'NY', tz: 'America/New_York', ticketUrl: amc('amc-84th-street-6') },
  { id: 't6', chain: 'amc', name: 'AMC 19th St. East 6', neighborhood: 'Flatiron', city: 'New York', state: 'NY', tz: 'America/New_York', ticketUrl: amc('amc-19th-st-east-6') },
  { id: 't7', chain: 'amc', name: 'AMC Village 7', neighborhood: 'East Village', city: 'New York', state: 'NY', tz: 'America/New_York', ticketUrl: amc('amc-village-7') },
  { id: 't8', chain: 'amc', name: 'AMC Magic Johnson Harlem 9', neighborhood: 'Harlem', city: 'New York', state: 'NY', tz: 'America/New_York', ticketUrl: amc('amc-magic-johnson-harlem-9') },
];
const theaterAt = (id: string, chain: Theater['chain'], name: string, neighborhood: string, ticketUrl: string): Theater =>
  ({ id, chain, name, neighborhood, city: 'New York', state: 'NY', tz: 'America/New_York', ticketUrl });
// Other chains' real Manhattan theaters, for picking chains in the demo.
theaters.push(
  theaterAt('t9', 'regal', 'Regal Times Square', 'Times Square', 'https://www.regmovies.com/theatres/regal-times-square-1929'),
  theaterAt('t10', 'regal', 'Regal Union Square', 'Union Square', 'https://www.regmovies.com/theatres/regal-union-square-screenx-4dx-1320'),
  theaterAt('t11', 'regal', 'Regal Essex Crossing', 'Lower East Side', 'https://www.regmovies.com/theatres/regal-essex-crossing-1412'),
  theaterAt('t12', 'alamo', 'Alamo Drafthouse Lower Manhattan', 'Financial District', 'https://drafthouse.com/nyc/theater/lower-manhattan'),
);
const MILES: Record<string, number> = {
  t1: 1.2, t2: 1.9, t3: 2.4, t4: 3.1, t5: 0.6, t6: 3.3, t7: 3.9, t8: 2.8, t9: 1.8, t10: 3.6, t11: 4.6, t12: 5.4,
};

const person = (id: string, first: string, last: string, avatarColor: string, moviesSeen: number): Person =>
  ({ id, firstName: first, lastInitial: last, avatarColor, moviesSeen, username: `${id}${last.toLowerCase()}` });
const people: Record<string, Person> = Object.fromEntries([
  person('maya', 'Maya', 'R', '#7fd1ff', 14), person('dev', 'Dev', 'P', '#b9f27c', 9), person('sam', 'Sam', 'K', '#ffd36b', 22),
  person('lena', 'Lena', 'T', '#d4a5ff', 6), person('omar', 'Omar', 'F', '#ffa98a', 11), person('jo', 'Jo', 'W', '#8affd2', 3),
  person('nina', 'Nina', 'B', '#ff9ccf', 17), person('theo', 'Theo', 'M', '#a5b4ff', 8),
].map((p) => [p.id, p]));

const me: Me = {
  // Signed out until you sign up (any email, any 6-digit code).
  id: ME, firstName: '', lastInitial: null, avatarColor: '#ff6a4d', moviesSeen: 0, username: null,
  email: null, stubsTier: 'a_list', topMovieIds: movies.slice(0, 4).map((m) => m.id),
};
people[ME] = me;

// Friends: Maya and Dev are friends, Sam has asked to be one.
const friendships = new Map<string, FriendState>([['maya', 'friends'], ['dev', 'friends'], ['sam', 'incoming']]);
const isFriend = (id: string) => friendships.get(id) === 'friends';

// Friend links. Lena's is the one the demo lets you open; yours is made on first use.
const friendLinks = new Map<string, string>([['lena-demo-link', 'lena'], ['theo-demo-link', 'theo']]);
export const DEMO_FRIEND_LINK = 'lena-demo-link';
const randomCode = () => Math.random().toString(36).slice(2, 14);

// Sample AMC showtimes (the real app loads them from Google via SerpApi). Every film plays at every
// theater at the three seeded-group times plus a few more picked from POOL. Seeded groups below use
// them; if today's time has passed, the seed moves to the next day.
const TIMES: [number, number][] = [[16, 30], [19, 15], [21, 45]];
const dayKeys = upcomingDays(7, new Date(), NY).map((d) => d.key);
const showtimes: Showtime[] = [];
function showtimeAt(movieId: string, theaterId: string, startsAt: Date, format = 'Standard') {
  const iso = startsAt.toISOString();
  let st = showtimes.find((s) => s.movieId === movieId && s.theaterId === theaterId && s.startsAt === iso);
  if (!st) {
    st = {
      id: `${movieId}-${theaterId}-${startsAt.getTime()}`, movieId, theaterId, startsAt: iso, format,
      purchaseUrl: theaters.find((t) => t.id === theaterId)?.ticketUrl ?? null, soldOut: false,
    };
    showtimes.push(st);
  }
  return st.id;
}
const POOL: [number, number][] = [[10, 30], [11, 45], [13, 15], [14, 40], [15, 50], [17, 20], [18, 10], [20, 5], [20, 40], [22, 30]];
const hash = (str: string) => [...str].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const sampled = new Set<string>();
function sampleShowtimes(movieId: string) {
  if (sampled.has(movieId)) return;
  sampled.add(movieId);
  for (const t of theaters) {
    const h = hash(movieId + t.id);
    const extra = POOL.filter((_, i) => (h >> i) & 1).slice(0, 4);
    dayKeys.forEach((day) => {
      for (const [hh, mm] of [...TIMES, ...extra]) {
        const at = nyWallTime(day, hh, mm);
        // The big theaters show some films in IMAX or Dolby.
        const special: Record<string, string> = { t1: 'IMAX', t2: 'Dolby Cinema', t9: 'RPX', t10: '4DX' };
        const format = special[t.id] && (h + hh) % 5 === 0 ? special[t.id] : 'Standard';
        showtimeAt(movieId, t.id, at, format);
      }
    });
  }
}
function slot(mv: string, th: string, day: number, timeIdx: number) {
  const [h, m] = TIMES[timeIdx];
  let at = nyWallTime(dayKeys[day], h, m);
  if (at <= new Date()) at = nyWallTime(dayKeys[day + 1], h, m);
  return showtimeAt(mv, th, at);
}

type Row = {
  id: string; showtimeId: string; hostId: string; visibility: Group['visibility']; joinMode: Group['joinMode'];
  capacity: number; note: string | null; inviteCode: string | null; cancelled: boolean;
  members: { userId: string; status: MemberStatus; seat: string | null; at: number }[];
};
const mem = (ids: string[], seats: Record<string, string> = {}) =>
  ids.map((userId, i) => ({ userId, status: 'approved' as MemberStatus, seat: seats[userId] ?? null, at: i }));
const groups: Row[] = [
  { id: 'g1', showtimeId: slot(M(6), 't1', 0, 1), hostId: 'maya', visibility: 'public', joinMode: 'open', capacity: 6, note: null, inviteCode: null, cancelled: false, members: mem(['maya', 'dev', 'lena'], { maya: 'G8', dev: 'G9' }) },
  { id: 'g2', showtimeId: slot(M(0), 't2', 0, 2), hostId: 'sam', visibility: 'public', joinMode: 'open', capacity: 8, note: null, inviteCode: null, cancelled: false, members: mem(['sam', 'omar', 'jo', 'nina', 'theo'], { sam: 'J12' }) },
  { id: 'g3', showtimeId: slot(M(1), 't4', 1, 1), hostId: 'nina', visibility: 'public', joinMode: 'approval', capacity: 4, note: null, inviteCode: null, cancelled: false, members: mem(['nina']) },
  { id: 'g4', showtimeId: slot(M(3), 't3', 0, 2), hostId: 'omar', visibility: 'public', joinMode: 'open', capacity: 5, note: null, inviteCode: null, cancelled: false, members: mem(['omar', 'theo']) },
  { id: 'g5', showtimeId: slot(M(6), 't2', 2, 0), hostId: 'jo', visibility: 'public', joinMode: 'open', capacity: 6, note: null, inviteCode: null, cancelled: false, members: mem(['jo', 'lena']) },
  // Friends' private groups: Dev's is open to his friends; Maya invited you to hers.
  { id: 'g6', showtimeId: slot(M(2), 't1', 1, 1), hostId: 'dev', visibility: 'private', joinMode: 'open', capacity: 4, note: null, inviteCode: 'd3v5fr1ends', cancelled: false, members: mem(['dev', 'theo']) },
  { id: 'g7', showtimeId: slot(M(4), 't3', 2, 2), hostId: 'maya', visibility: 'private', joinMode: 'approval', capacity: 4, note: null, inviteCode: 'mayam0v1e5', cancelled: false, members: mem(['maya']) },
];
// Movies you've already seen with a group (the Profile's "Movies seen").
const daysAgo = (d: number, h: number) => { const t = new Date(Date.now() - d * 86_400_000); t.setHours(h, 0, 0, 0); return t; };
groups.push(
  { id: 'p1', showtimeId: showtimeAt(M(5), 't1', daysAgo(4, 19)), hostId: 'maya', visibility: 'private', joinMode: 'open', capacity: 4, note: null, inviteCode: null, cancelled: false, members: mem(['maya', ME, 'dev']) },
  { id: 'p2', showtimeId: showtimeAt(M(7), 't2', daysAgo(11, 20)), hostId: 'dev', visibility: 'private', joinMode: 'open', capacity: 4, note: null, inviteCode: null, cancelled: false, members: mem(['dev', ME]) },
);
const invites = new Set<string>(['g7:me']);
const invited = (gid: string, uid = ME) => invites.has(`${gid}:${uid}`);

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
say('g6', 'dev', 'Friends only, come through');
say('g7', 'maya', 'Who’s in? 🍿');

const blocked = new Set<string>();
const listeners = new Map<string, Set<() => void>>();
const notify = (key: string) => {
  listeners.get(key)?.forEach((f) => f());
  // The Chats tab hears about one-on-one messages only.
  if (key.startsWith('dm:')) listeners.get('*')?.forEach((f) => f());
};
const listen = (key: string, onChange: () => void) => {
  const set = listeners.get(key) ?? new Set();
  set.add(onChange);
  listeners.set(key, set);
  return () => { set.delete(onChange); };
};

// One-on-one chats: `groupId` holds the other person's id.
const dms: Message[] = [];
const dm = (partner: string, from: string, body: string, minutesAgo = 0) => dms.push({
  id: `d${++msgSeq}`, groupId: partner, userId: from, kind: 'text', body,
  createdAt: new Date(Date.now() - minutesAgo * 60_000).toISOString(), authorName: display(people[from] ?? me),
});
dm('dev', ME, 'Saw your group for Saturday, might come', 26 * 60);
dm('dev', 'dev', 'Do it, there’s room', 25 * 60);
dm('maya', 'maya', 'Free this weekend? Thinking a late show 🎬', 40);
/** `${kind}:${id}` → when you last opened that chat. Dev's is read, Maya's isn't. */
const reads = new Map<string, string>([['dm:dev', new Date().toISOString()]]);

const showtimeDetail = (id: string): ShowtimeDetail => {
  const s = showtimes.find((x) => x.id === id) ?? fail('showtime_unavailable');
  return { ...s, movie: movies.find((m) => m.id === s.movieId)!, theater: theaters.find((t) => t.id === s.theaterId)! };
};
const myStatus = (g: Row) => g.members.find((m) => m.userId === ME)?.status ?? null;
const approvedCount = (g: Row) => g.members.filter((m) => m.status === 'approved').length;
const visible = (g: Row) => !g.cancelled && (
  g.visibility === 'public' || ['approved', 'pending'].includes(myStatus(g) ?? '') || isFriend(g.hostId) || invited(g.id));
const upcoming = (g: Row) => new Date(showtimeDetail(g.showtimeId).startsAt) > new Date();

function toGroup(g: Row): Group {
  const isHost = g.hostId === ME;
  const ordered = [...g.members]
    .filter((m) => m.status === 'approved' || (m.status === 'pending' && (isHost || m.userId === ME)))
    .sort((a, b) => Number(b.userId === g.hostId) - Number(a.userId === g.hostId) || a.at - b.at);
  return {
    id: g.id, showtime: showtimeDetail(g.showtimeId), hostId: g.hostId, visibility: g.visibility, joinMode: g.joinMode,
    capacity: g.capacity, note: g.note, inviteCode: myStatus(g) === 'approved' ? g.inviteCode : null,
    invitedIds: myStatus(g) === 'approved'
      ? [...invites].filter((k) => k.startsWith(`${g.id}:`)).map((k) => k.slice(g.id.length + 1)) : [],
    members: ordered.map((m) => ({ person: people[m.userId], status: m.status, seat: m.seat })),
    myStatus: myStatus(g),
  };
}
const requireAccount = () => { if (!hasAccount(me)) fail('verification_required'); };
const inGroupFor = (showtimeId: string) =>
  groups.some((g) => !g.cancelled && g.showtimeId === showtimeId && ['approved', 'pending'].includes(myStatus(g) ?? ''));

let pendingProfile: { first: string; last: string; username: string } | null = null;
function applyProfile(first: string, last: string, username: string) {
  const f = first.trim().replace(/\s+/g, ' ');
  const u = normalizeUsername(username);
  if (!f || f.length > 40) fail('invalid_name');
  if (!USERNAME_RE.test(u)) fail('invalid_username');
  if (Object.values(people).some((p) => p.id !== ME && p.username === u)) fail('username_taken');
  me.firstName = f;
  me.lastInitial = last.trim().slice(0, 1).toUpperCase() || null;
  me.username = u;
}

export const mockBackend: Backend = {
  kind: 'mock',

  async listMovies() { await wait(); return movies; },
  async listTheaters() { await wait(); return theaters; },
  async nearbyTheaters(zip, limit = 10, chains): Promise<NearbyTheater[]> {
    await wait();
    if (!/^\d{5}$/.test(zip.trim())) fail('unknown_zip');
    return theaters.filter((t) => !chains?.length || chains.includes(t.chain)).map((t) => ({ theater: t, miles: MILES[t.id] })).sort((a, b) => a.miles - b.miles).slice(0, limit);
  },
  async noteTheaterPick() { await wait(50); return false; },
  async getShowtime(id) { await wait(); return showtimeDetail(id); },
  async listShowtimes({ movieId, theaterId, theaterIds }) {
    await wait();
    for (const m of movieId ? [movieId] : movies.map((x) => x.id)) sampleShowtimes(m);
    const soon = Date.now() + 5 * 60_000;
    return showtimes.filter((s) => (!movieId || s.movieId === movieId) && (!theaterId || s.theaterId === theaterId) && (!theaterIds || theaterIds.includes(s.theaterId)) && Date.parse(s.startsAt) > soon)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  },

  async listGroups({ showtimeId, movieId, dayKey, excludeMine }) {
    await wait();
    return groups
      .filter((g) => visible(g) && upcoming(g))
      .filter((g) => !showtimeId || g.showtimeId === showtimeId)
      .filter((g) => !movieId || showtimeDetail(g.showtimeId).movieId === movieId)
      .filter((g) => !dayKey || showDayKey(showtimeDetail(g.showtimeId).startsAt, NY) === dayKey)
      .filter((g) => !excludeMine || !myStatus(g))
      .map(toGroup)
      .sort((a, b) => a.showtime.startsAt.localeCompare(b.showtime.startsAt));
  },
  async myGroups() {
    await wait();
    const cutoff = Date.now() - 3 * 3_600_000;
    return groups.filter((g) => visible(g) && myStatus(g) && Date.parse(showtimeDetail(g.showtimeId).startsAt) > cutoff).map(toGroup)
      .sort((a, b) => a.showtime.startsAt.localeCompare(b.showtime.startsAt));
  },
  async pastGroups() {
    await wait();
    if (!hasAccount(me)) return [];
    return groups.filter((g) => !g.cancelled && myStatus(g) === 'approved' && !upcoming(g)).map(toGroup)
      .sort((a, b) => b.showtime.startsAt.localeCompare(a.showtime.startsAt));
  },
  async getGroup(id) {
    await wait();
    const g = groups.find((x) => x.id === id);
    if (!g || !visible(g)) fail('group_not_found');
    return toGroup(g!);
  },
  async createGroup(input: NewGroupInput) {
    await wait();
    requireAccount();
    const at = new Date(input.startsAt);
    if (at.getTime() < Date.now() + 5 * 60_000 || at.getTime() > Date.now() + 14 * 86_400_000) fail('invalid_time');
    if (!movies.some((m) => m.id === input.movieId)) fail('movie_unavailable');
    at.setSeconds(0, 0);
    const showtimeId = showtimeAt(input.movieId, input.theaterId, at);
    if (inGroupFor(showtimeId)) fail('already_in_group_for_showtime');
    const id = `g${Date.now()}`;
    groups.push({
      id, showtimeId, hostId: ME, visibility: input.visibility, joinMode: input.joinMode,
      capacity: input.capacity, note: input.note.trim() || null,
      inviteCode: Math.random().toString(16).slice(2, 14),
      cancelled: false, members: [{ userId: ME, status: 'approved', seat: null, at: Date.now() }],
    });
    return id;
  },
  async joinGroup(id, inviteCode) {
    await wait(200);
    requireAccount();
    const g = groups.find((x) => x.id === id && !x.cancelled) ?? fail('group_not_found');
    if (g.visibility === 'private' && g.inviteCode !== inviteCode && !isFriend(g.hostId) && !invited(g.id)) fail('group_not_found');
    const existing = myStatus(g);
    if (existing === 'approved' || existing === 'pending') return existing;
    if (existing === 'declined' || existing === 'removed') fail('cannot_join');
    if (g.members.some((m) => m.status === 'approved' && blocked.has(m.userId))) fail('cannot_join');
    if (inGroupFor(g.showtimeId)) fail('already_in_group_for_showtime');
    if (approvedCount(g) >= g.capacity) fail('group_full');
    const status = g.joinMode === 'open' || invited(g.id) ? 'approved' : 'pending';
    g.members = g.members.filter((m) => m.userId !== ME);
    g.members.push({ userId: ME, status, seat: null, at: Date.now() });
    if (status === 'approved') { say(id, ME, `${me.firstName} joined the group`, 'system'); notify(id); }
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
    say(id, ME, `${me.firstName} left the group`, 'system');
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
  async setGroupVisibility(id, visibility) {
    await wait();
    const g = groups.find((x) => x.id === id && !x.cancelled);
    if (!g || g.hostId !== ME) fail('not_host');
    g!.visibility = visibility;
  },
  async inviteFriends(groupId, userIds) {
    await wait();
    const g = groups.find((x) => x.id === groupId)!;
    if (myStatus(g) !== 'approved') fail('not_member');
    for (const uid of userIds.filter(isFriend)) {
      if (invited(groupId, uid) || g.members.some((m) => m.userId === uid && m.status === 'approved')) continue;
      invites.add(`${groupId}:${uid}`);
      // Demo: the friend says yes a moment later.
      setTimeout(() => {
        if (g.cancelled || approvedCount(g) >= g.capacity || g.members.some((m) => m.userId === uid && m.status === 'approved')) return;
        g.members = g.members.filter((m) => m.userId !== uid);
        g.members.push({ userId: uid, status: 'approved', seat: null, at: Date.now() });
        say(groupId, uid, `${people[uid].firstName} joined the group`, 'system');
        notify(groupId);
      }, 2500);
    }
  },

  async listFriends() {
    await wait();
    if (!hasAccount(me)) return [];
    return [...friendships].filter(([id]) => !blocked.has(id)).map(([id, state]) => ({ person: people[id], state }));
  },
  async friendPlans() {
    await wait();
    if (!hasAccount(me)) return [];
    const plans = [];
    for (const g of groups) {
      if (!visible(g) || !upcoming(g)) continue;
      const going = g.members.filter((m) => m.status === 'approved').map((m) => m.userId);
      // Shown next to the host if they're your friend, otherwise next to the first friend going.
      const friend = [g.hostId, ...going].find((id) => going.includes(id) && isFriend(id) && !blocked.has(id));
      if (friend) plans.push({ friend: people[friend], group: toGroup(g), invitedYou: invited(g.id) });
    }
    return plans.sort((a, b) => a.group.showtime.startsAt.localeCompare(b.group.showtime.startsAt));
  },
  async myFriendCode() {
    await wait(60);
    requireAccount();
    const mine = [...friendLinks].find(([, id]) => id === ME)?.[0];
    if (mine) return mine;
    const code = randomCode();
    friendLinks.set(code, ME);
    return code;
  },
  async resetFriendCode() {
    await wait();
    requireAccount();
    for (const [c, id] of friendLinks) if (id === ME) friendLinks.delete(c);
    const code = randomCode();
    friendLinks.set(code, ME);
    return code;
  },
  async previewFriendLink(code) {
    await wait(100);
    const id = friendLinks.get(code);
    if (!id || blocked.has(id) || !people[id].firstName) return null;
    return { person: people[id], state: id === ME ? 'self' : friendships.get(id) ?? null };
  },
  async addFriendByLink(code) {
    await wait();
    requireAccount();
    const id = friendLinks.get(code);
    if (!id || id === ME || blocked.has(id)) fail('cannot_add');
    friendships.set(id!, 'friends');
    return 'friends';
  },
  async findUser(username) {
    await wait();
    requireAccount();
    const u = normalizeUsername(username);
    const p = Object.values(people).find((x) => x.username === u && x.firstName && !blocked.has(x.id));
    return p ? { person: p, state: p.id === ME ? 'self' : friendships.get(p.id) ?? null } : null;
  },
  async addFriend(userId) {
    await wait();
    requireAccount();
    if (blocked.has(userId) || !people[userId] || userId === ME) fail('cannot_add');
    const now = friendships.get(userId);
    if (now === 'incoming') { friendships.set(userId, 'friends'); return 'friends'; }
    if (now) return now;
    friendships.set(userId, 'outgoing');
    // Demo: they accept a moment later.
    setTimeout(() => { if (friendships.get(userId) === 'outgoing') friendships.set(userId, 'friends'); }, 3000);
    return 'outgoing';
  },
  async respondToFriend(userId, accept) {
    await wait();
    if (friendships.get(userId) !== 'incoming') fail('no_pending_request');
    if (accept) friendships.set(userId, 'friends'); else friendships.delete(userId);
  },
  async removeFriend(userId) {
    await wait();
    if (friendships.get(userId) !== 'incoming') friendships.delete(userId);
  },

  async listMessages(groupId) {
    await wait(60);
    const g = groups.find((x) => x.id === groupId);
    if (!g || myStatus(g) !== 'approved') return [];
    return messages.filter((m) => m.groupId === groupId && !(m.userId && blocked.has(m.userId)));
  },
  async sendMessage(groupId, body) {
    await wait(60);
    requireAccount();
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
    return listen(groupId, onChange);
  },
  async listChats() {
    await wait(60);
    const threads: ChatThread[] = [];
    for (const partner of new Set(dms.map((m) => m.groupId))) {
      if (blocked.has(partner)) continue;
      const last = dms.filter((m) => m.groupId === partner).at(-1)!;
      const read = reads.get(`dm:${partner}`);
      const mine = last.userId === ME;
      threads.push({
        id: partner, person: people[partner], last: { body: last.body, mine, createdAt: last.createdAt },
        unread: !mine && (!read || last.createdAt > read),
      });
    }
    return threads.sort((a, b) => b.last.createdAt.localeCompare(a.last.createdAt));
  },
  async listDirectMessages(userId) {
    await wait(60);
    if (blocked.has(userId)) return [];
    return dms.filter((m) => m.groupId === userId);
  },
  async sendDirectMessage(userId, body) {
    await wait(60);
    requireAccount();
    if (!isFriend(userId) || blocked.has(userId)) fail('not_friends');
    const first = !dms.some((m) => m.groupId === userId && m.userId === ME);
    dm(userId, ME, body.trim());
    notify(`dm:${userId}`);
    // A little life in the demo: a friend answers the first message you send them.
    if (first) setTimeout(() => { dm(userId, userId, 'Ha, yes! Send me a time 🍿'); notify(`dm:${userId}`); }, 1500);
  },
  subscribeChats(onChange) {
    return listen('*', onChange);
  },
  async prepareChat() {},
  async markChatRead(kind, id) {
    reads.set(`${kind}:${id}`, new Date().toISOString());
  },

  async blockUser(userId) { await wait(); blocked.add(userId); friendships.delete(userId); },
  async reportUser() { await wait(); },

  async getMe() { await wait(60); return { ...me }; },
  // Demo: any email, and any 6-digit code "arrives". The sign-up profile is applied on confirm, like the server.
  async sendEmailCode(email, _create, profile) {
    await wait(400);
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) fail('Unable to validate email address');
    pendingProfile = profile ?? null;
  },
  // Demo: Google "returns" a signed-in Alex Chen with no username yet.
  async signInWithGoogle() {
    await wait(500);
    me.email = 'alex.chen@gmail.com';
    me.suggestedName = { first: 'Alex', last: 'Chen' };
  },
  async confirmEmailCode(email, code) {
    await wait(400);
    if (!/^\d{6}$/.test(code)) fail('invalid_code');
    me.email = email.trim().toLowerCase();
    if (pendingProfile && !me.username) {
      try { applyProfile(pendingProfile.first, pendingProfile.last, pendingProfile.username); } catch { /* the app asks again */ }
    }
    pendingProfile = null;
  },
  async usernameAvailable(username) {
    await wait(150);
    const u = normalizeUsername(username);
    return USERNAME_RE.test(u) && !Object.values(people).some((p) => p.id !== ME && p.username === u);
  },
  async setProfile(first, last, username) {
    await wait(200);
    if (!me.email) fail('not_signed_in');
    applyProfile(first, last, username);
  },
  onAuthChange() { return () => {}; },
  async signOut() {
    await wait(100);
    Object.assign(me, { firstName: '', lastInitial: null, email: null, username: null, suggestedName: null });
  },
};
