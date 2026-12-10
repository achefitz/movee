# PlusOne

Find people to see a movie with. NYC, AMC theaters only (v1).

Expo SDK 58 (React Native + TypeScript, Expo Router) · Supabase (auth, Postgres, realtime, RLS) · Persona for ID + selfie.

Design and data model: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Run it

```bash
npm install
npx expo start
```

With no env vars set, the app runs on an **in-memory demo backend** with the prototype's sample films and
people, so every screen works without keys. Any phone number and any 6-digit code pass verification, and
the ID check finishes by itself after a couple of seconds.

The demo's films are **real**: `src/data/tmdb-now-playing.json` is a snapshot of what's in US theaters, from
TMDB (titles, posters, backdrops, runtimes, US ratings; older films flagged "Back in theaters"). Showtimes and
people are still sample data, because TMDB has no showtimes. To refresh the snapshot:

```bash
TMDB_READ_ACCESS_TOKEN=... node scripts/fetch-tmdb.mjs
```

To use Supabase, copy `.env.example` to `.env` and fill in the project URL and anon key.

## Screens

| Route | Screen |
|---|---|
| `(tabs)/index` | Movies: groups forming tonight, now playing |
| `movie/[id]` | Movie detail: day picker, AMC theaters, showtime chips with group counts |
| `showtime/[id]` | Groups for one showtime, start a group |
| `group/[id]` | Group page: join or request, buy on AMC, seats, realtime chat, invite friends, make private/public (host), approve requests, block, report, leave |
| `group/new` | Start a group: size, private (friends) or public, open or approval, note |
| `verify` | Phone OTP, then ID and selfie (Persona), then review (modal) |
| `(tabs)/profile` | Profile, verification state, AMC Stubs tier, top 4 films, safety |
| `(tabs)/groups` | My Groups |
| `(tabs)/friends` | Friends, each with their upcoming groups and a one-tap Join; friend requests |
| `friends/add` | Add friends from phone contacts (hashed numbers only); text invites for the rest |
| `invite/[code]` | Private group invite link |

## Supabase setup

1. `supabase db push` applies `supabase/migrations/` (`0001_init.sql`, `0002_friends.sql`). For local dev, also load `supabase/seed.sql`.
2. Turn on **Phone** auth with an SMS provider (Twilio, MessageBird…).
3. Deploy the functions:
   - `persona-start`: secrets `PERSONA_API_KEY`, `PERSONA_TEMPLATE_ID` (an ID + selfie template), `APP_REDIRECT_URI=plusone://verify-done`
   - `persona-webhook` with `--no-verify-jwt`: secret `PERSONA_WEBHOOK_SECRET`. Point Persona's webhook at it for `inquiry.approved`, `inquiry.declined` and `inquiry.failed`.
   - `sync-showtimes`: secret `CRON_SECRET`. Implement the `ShowtimeProvider` once a data source is chosen, then schedule it.

## Checks

```bash
npm run typecheck
```

```bash
PGURL=postgres://postgres@localhost:5432 npm run test:db
```

`test:db` runs 59 schema and RLS checks on a plain local Postgres, using a stub of Supabase's `auth` schema.
It covers the verification gate, capacity, private invite codes, approvals, seat format, blocking, reports,
host handoff, friend requests, contact matching, friends seeing and joining private groups, invites, and
switching a group between private and public.

```bash
npx expo export -p web
```

```bash
node e2e/smoke.web.js
```

The smoke test needs the export served at `BASE_URL` (default `http://localhost:8099`) with an SPA fallback.
It clicks through browse, join, verify, chat, seat, report and start-a-group on the demo backend.
