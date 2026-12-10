# PlusOne

Find people to see a movie with. NYC, AMC theaters only (v1).

Expo SDK 58 (React Native + TypeScript, Expo Router) · Supabase (email + password sign-in, Postgres, realtime, RLS).

Design and data model: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Run it

```bash
npm install
npx expo start
```

With no env vars set, the app runs on an **in-memory demo backend** with the prototype's sample films and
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

To use Supabase, copy `.env.example` to `.env` and fill in the project URL and anon key.

## Screens

| Route | Screen |
|---|---|
| `(tabs)/index` | Movies: groups forming tonight, now playing |
| `movie/[id]` | Movie detail: next 7 days with group counts, the groups going that day, start a group |
| `showtime/[id]` | Groups for one showtime (start button prefills theater and time) |
| `group/[id]` | Group page: join or request, buy on AMC, seats, realtime chat, invite friends, make private/public (host), approve requests, block, report, leave |
| `group/new` | Start a group: AMC theater, day, typed showtime, size, private (friends) or public, open or approval, note |
| `signup` | Create an account (name, email, password) or sign in (modal) |
| `(tabs)/profile` | Profile, your email (only you see it), AMC Stubs tier, top 4 films, safety, sign out |
| `(tabs)/groups` | My Groups |
| `(tabs)/friends` | Friends, each with their upcoming groups and a one-tap Join; friend requests |
| `friends/add` | Your friend link: text it, copy it, or make a new one |
| `add/[code]` | Someone's friend link: one tap to add them (signs you up first if needed) |
| `invite/[code]` | Private group invite link |

## Supabase setup

1. `supabase db push` applies `supabase/migrations/` (`0001_init.sql` … `0005_email_accounts.sql`).
2. Load `supabase/seed.sql` (the 4 AMC theaters) and `supabase/movies.sql` (the films now playing).
   To refresh the films: `node scripts/fetch-tmdb.mjs`, then `node scripts/movies-sql.mjs`, then run the
   new `movies.sql` again. Films that dropped off the list are hidden, not deleted.
3. In **Authentication → Sign In / Providers → Email**, keep Email on and turn **Confirm email** off.
   Then sign-up needs no email at all, so it costs nothing and needs no mail provider. (Supabase's
   built-in mailer only sends to your own team's addresses, so with it on, friends couldn't sign up.)
4. Later, once there's a showtime feed: deploy `sync-showtimes` (secret `CRON_SECRET`) and implement its
   `ShowtimeProvider`. Host-entered showtimes keep working next to it (`showtimes.source`).

Accounts are an email, a password and a name. Nobody's email is shown to anyone. There's no "Forgot password"
yet, because sending reset emails needs a mail provider (Resend, Brevo… have free tiers); until then, reset a
password in the Supabase dashboard (Authentication → Users). There's no ID check; the Persona ID + selfie flow
can be brought back from git history (`supabase/functions/persona-*`).

## Hosting on Render (free)

A **Static Site**, separate from Movee's blueprint (that one deploys `main`; PlusOne lives on its own branch).
In Render: **New → Static Site**, pick this repo, then:

| Setting | Value |
|---|---|
| Branch | `claude/plusone-app-1796856123` |
| Root Directory | `plusone` |
| Build Command | `npm ci && npm run build:web` |
| Publish Directory | `dist` |
| Environment | `NODE_VERSION` = `22`, `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` |
| Redirects/Rewrites | Source `/*`, Destination `/index.html`, Action **Rewrite** (so `/add/…`, `/group/…` links open) |

The Supabase values are baked in at build time: after changing them, use **Manual Deploy → Clear build cache &
deploy**. Each push to the branch redeploys. The anon key is meant to be public; RLS and the functions guard the data.

## Checks

```bash
npm run typecheck
```

```bash
PGURL=postgres://postgres@localhost:5432 npm run test:db
```

`test:db` runs 93 schema and RLS checks on a plain local Postgres, using a stub of Supabase's `auth` schema.
It covers the account gate (signed in with a name), capacity, private invite codes, approvals, seat format, blocking, reports,
host handoff, friend requests, friend links (reset, blocked, signed out), friends seeing and joining private groups, invites, and
switching a group between private and public.

```bash
npx expo export -p web
```

```bash
node e2e/smoke.web.js
```

The smoke test needs the export served at `BASE_URL` (default `http://localhost:8099`) with an SPA fallback.
It clicks through browse, join, sign-up, chat, seat, report and start-a-group on the demo backend.
