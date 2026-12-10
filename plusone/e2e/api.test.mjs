// End-to-end checks of the server against a real database.
// Usage: start the server (npm start, with DATABASE_URL), then: node e2e/api.test.mjs [http://localhost:8080]
const BASE = process.argv[2] ?? 'http://localhost:8080';
let failures = 0;
const ok = (label, cond, extra = '') => {
  if (!cond) failures++;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${label}${extra ? ` (${extra})` : ''}`);
};

async function post(path, body, token) {
  const res = await fetch(`${BASE}/api/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  return { status: res.status, ...(await res.json()) };
}
const call = async (token, method, ...args) => {
  const r = await post(`call/${method}`, { args }, token);
  if (r.error) throw new Error(r.error);
  return r.result;
};
const err = async (p) => { try { await p; return null; } catch (e) { return e.message; } };

const run = Date.now().toString(36);
const emailA = `alex-${run}@example.com`;
const emailB = `bo-${run}@example.com`;

const a = await post('auth/signup', { email: emailA, password: 'popcorn-2026', first: 'Alex', last: 'Chen' });
ok('A signs up', !!a.token);
const A = a.token;
ok('duplicate email refused', (await post('auth/signup', { email: emailA.toUpperCase(), password: 'popcorn-2026', first: 'X' })).error === 'User already registered');
ok('short password refused', (await post('auth/signup', { email: `x${emailA}`, password: 'short', first: 'X' })).error === 'weak_password');
ok('wrong password refused', (await post('auth/signin', { email: emailA, password: 'nope-nope-nope' })).error === 'Invalid login credentials');
const A2 = (await post('auth/signin', { email: ` ${emailA.toUpperCase()} `, password: 'popcorn-2026' })).token;
ok('A signs in (any case, spaces)', !!A2);
const meA = await call(A, 'getMe');
ok('getMe has name and email', meA?.firstName === 'Alex' && meA.lastInitial === 'C' && meA.email === emailA);

const movies = await call(null, 'listMovies');
const theaters = await call(null, 'listTheaters');
ok('movies and theaters signed out', movies.length === 12 && theaters.length === 4, `${movies.length} / ${theaters.length}`);

// Tomorrow 7:30pm New York, whatever the server's clock zone.
const tomorrow = new Date(Date.now() + 36 * 3600e3);
const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(tomorrow);
const offset = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', timeZoneName: 'longOffset' })
  .formatToParts(tomorrow).find((p) => p.type === 'timeZoneName').value.replace('GMT', '');
const startsAt = new Date(`${ymd}T19:30:00${offset}`).toISOString();

const gid = await call(A, 'createGroup', {
  movieId: movies[0].id, theaterId: theaters[0].id, startsAt, capacity: 4, joinMode: 'open', visibility: 'private', note: 'Lobby',
});
ok('A starts a private group', typeof gid === 'string');
const g = await call(A, 'getGroup', gid);
ok('group has showtime, invite code, host', g.showtime.movie.id === movies[0].id && g.showtime.startsAt === startsAt
  && !!g.inviteCode && g.myStatus === 'approved' && g.members.length === 1, g.showtime.startsAt);
ok('past time refused', (await err(call(A, 'createGroup', { ...g, movieId: movies[1].id, theaterId: theaters[0].id, startsAt: new Date(Date.now() - 3600e3).toISOString(), capacity: 4, joinMode: 'open', visibility: 'public', note: '' }))) === 'invalid_time');

const B = (await post('auth/signup', { email: emailB, password: 'nachos-2026', first: 'Bo', last: '' })).token;
ok('B signs up', !!B);
ok('B cannot see A private group yet', (await call(B, 'listGroups', { movieId: movies[0].id })).length === 0);
const code = await call(A, 'myFriendCode');
const preview = await call(null, 'previewFriendLink', code);
ok('friend link preview works signed out', preview?.person.firstName === 'Alex' && preview.state === null);
ok('signed out cannot add by link', (await err(call(null, 'addFriendByLink', code))) === 'not_allowed');
ok('B adds A by link', (await call(B, 'addFriendByLink', code)) === 'friends');
const plans = await call(B, 'friendPlans');
ok('B sees A plan next to A', plans.length === 1 && plans[0].friend.firstName === 'Alex' && plans[0].group.id === gid);
ok('B joins in one tap', (await call(B, 'joinGroup', gid)) === 'approved');
await call(A, 'sendMessage', gid, 'Meet at the popcorn stand');
await call(B, 'setSeat', gid, 'G9');
const msgs = await call(B, 'listMessages', gid);
ok('B reads chat', msgs.some((m) => m.body === 'Meet at the popcorn stand' && m.authorName === 'Alex C.'));
const g2 = await call(A, 'getGroup', gid);
ok('A sees B with seat', g2.members.some((m) => m.person.firstName === 'Bo' && m.seat === 'G9'));
ok('A my groups', (await call(A, 'myGroups')).length === 1);
ok('A friends list', (await call(A, 'listFriends')).some((f) => f.person.firstName === 'Bo' && f.state === 'friends'));

ok('signed out sees no groups', (await call(null, 'listGroups', {})).length === 0);
ok('signed out cannot make a link', (await err(call(null, 'myFriendCode'))) === 'not_allowed');
ok('bad token is treated as signed out', (await call('garbage', 'getMe')) === null);
ok('unknown method 404', (await post('call/dropTables', { args: [] }, A)).status === 404);
ok('B cannot change A group', (await err(call(B, 'setGroupVisibility', gid, 'public'))) === 'not_host');

await post('auth/signout', {}, B);
ok('signed-out token stops working', (await call(B, 'getMe')) === null);
ok('web app served for client routes', (await fetch(`${BASE}/add/${code}`)).headers.get('content-type')?.startsWith('text/html'));

console.log(failures ? `${failures} FAILED` : 'all passed');
process.exit(failures ? 1 : 0);
