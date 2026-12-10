# PlusOne

Find people to see a movie with. NYC, AMC theaters only (v1).

Expo SDK 58 (React Native + TypeScript, Expo Router) · a small Node server (`server/`) · Postgres on Neon
(email + password accounts, row-level security). Hosted on Render, the same setup as Movee.

Design and data model: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Run it

```bash
npm install
npx expo start
```

`npx expo start` runs the app on an **in-memory demo backend** with the prototype's sample films and
people, so every screen works without keys. You start signed out; any email and any password of 8+
characters sign you in.

The demo's films are **real**: `src/data/tmdb-now-playing.json` is a snapshot of what's in US theaters, from
TMDB (titles, posters, backdrops, runtimes, US ratings; older films flagged "Back in theaters"). People and
groups in the demo are sample data. To refresh the snapshot:

```bash
TMDB_READ_ACCESS_TOKEN=... node scripts/fetch-tmdb.mjs
```

## Showtimes come from the host

There's no showtime feed yet (AMC's API needs vendor approval; TMDB has none). Instead, whoever starts a
group picks the film, the AMC theater, the day (next 7 days) and types the time from AMC's site ("7:30pm",
"19:30", "730p"). `create_group_at()` checks the time is 5 minutes to 14 days out and the film is still in
theaters, then reuses the showtime row if someone already picked the same film, theater and minute, so
groups for the same screening sit together. The movie page lists the groups going each day.


## Screens

| Route | Screen |
|---|---|
| `(tabs)/index` | Movies: groups forming tonight, now playing |
| `movie/[id]` | Movie detail: next 7 days with group counts, the groups going that day, start a group |
| `showtime/[id]` | Groups for one showtime (start button prefills theater and time) |
| `group/[id]` | Group page: join or request, buy on AMC, seats, chat (refreshes every 4 s), invite friends, make private/public (host), approve requests, block, report, leave |
| `group/new` | Start a group: AMC theater, day, typed showtime, size, private (friends) or public, open or approval, note |
| `signup` | Create an account (name, email, password) or sign in (modal) |
| `(tabs)/profile` | Profile, your email (only you see it), AMC Stubs tier, top 4 films, safety, sign out |
| `(tabs)/groups` | My Groups |
| `(tabs)/friends` | Friends, each with their upcoming groups and a one-tap Join; friend requests |
| `friends/add` | Your friend link: text it, copy it, or make a new one |
| `add/[code]` | Someone's friend link: one tap to add them (signs you up first if needed) |
| `invite/[code]` | Private group invite link |

## Running it for real (Neon + Render)

One Render **Web Service** runs `server/`, which serves both the web app and its API at `/api`. The
data lives in Neon. Both are free.

**Neon.** Create a project (or a new database in your Movee project: Movee's tables stay separate) and copy
its connection string (`postgresql://…neon.tech/…?sslmode=require`).

**Render.** New → Web Service, pick this repo, then:

| Setting | Value |
|---|---|
| Branch | `claude/plusone-app-1796856123` |
| Root Directory | `plusone` |
| Runtime | Node |
| Build Command | `npm ci && npm run build:web && npm run db:migrate` |
| Start Command | `npm start` |
| Instance type | Free |
| Health Check Path | `/api/health` |
| Environment | `NODE_VERSION` = `22`, `DATABASE_URL` = the Neon connection string |

Every deploy builds the app and runs `db:migrate`: `db/platform.sql` (roles, `auth.users`, sessions), any
new `db/migrations/*`, the 4 AMC theaters (`db/seed.sql`) and the films now playing (`db/movies.sql`).
Each push to the branch redeploys. Free Render services sleep after 15 minutes idle; the first visit after
that takes about a minute.

To refresh the films: `TMDB_READ_ACCESS_TOKEN=… node scripts/fetch-tmdb.mjs`, then `node scripts/movies-sql.mjs`,
commit, push. Films that dropped off the list are hidden, not deleted.

Locally against a database: `DATABASE_URL=… npm run db:migrate`, `npm run build:web`, `DATABASE_URL=… npm start`
(port 8080).

**Accounts** are an email, a password (8+ characters, scrypt-hashed) and a name. Nobody's email is shown to
anyone. Sessions are random tokens kept on the device; the server stores only their SHA-256 (60 days,
renewed on use). There's no "Forgot password" yet, because sending reset emails needs a mail provider
(Resend, Brevo… have free tiers). Until then, set a new password from a shell:

```bash
node -e "const c=require('crypto');const s=c.randomBytes(16);console.log('scrypt\$'+s.toString('base64')+'\$'+c.scryptSync(process.argv[1],s,64).toString('base64'))" 'new-password'
```

then in Neon's SQL editor: `update auth.users set password_hash = '<output>' where lower(email) = '<their email>';`

Later, with a showtime feed: add a provider that upserts `showtimes` with `source = 'provider'`;
host-entered showtimes keep working next to it.

## Checks

```bash
npm run typecheck
```

```bash
PGURL=postgres://postgres@localhost:5432 npm run test:db
```

`test:db` runs 93 schema and RLS checks on a plain local Postgres (with `db/platform.sql`, as on Neon).
It covers the account gate (signed in with a name), capacity, private invite codes, approvals, seat format, blocking, reports,
host handoff, friend requests, friend links (reset, blocked, signed out), friends seeing and joining private groups, invites, and
switching a group between private and public.

```bash
DATABASE_URL=… npm start
```

```bash
node e2e/api.test.mjs http://localhost:8080
```

`api.test.mjs` signs two people up, starts a private group, adds a friend by link, joins, chats, posts a seat
and checks what signed-out callers can't do, against the real server and database.

```bash
npm run build:demo
```

```bash
node e2e/smoke.web.js
```

The smoke test needs the export served at `BASE_URL` (default `http://localhost:8099`) with an SPA fallback.
It clicks through browse, join, sign-up, chat, seat, report and start-a-group on the demo backend.
