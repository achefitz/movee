# PlusOne

Find people to see a movie with. NYC, AMC theaters only (v1).

Expo SDK 58 (React Native + TypeScript, Expo Router) · Supabase (email sign-in with a code, Postgres, realtime, RLS).

Design and data model: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Run it

```bash
npm install
npx expo start
```

With no env vars set, the app runs on an **in-memory demo backend** with the prototype's sample films and
people, so every screen works without keys. You start signed out; any email and any 6-digit code
sign you in.

The demo's films are **real**: `src/data/tmdb-now-playing.json` is a snapshot of what's in US theaters, from
TMDB (titles, posters, backdrops, runtimes, US ratings; older films flagged "Back in theaters"). People and
groups in the demo are sample data. To refresh the snapshot:

```bash
TMDB_READ_ACCESS_TOKEN=... node scripts/fetch-tmdb.mjs
```

## Showtimes

**Real AMC times, from Google.** The `sync-showtimes` Edge Function searches Google for each theater's
showtimes through [SerpApi](https://serpapi.com/showtimes-results) (one search returns about a week),
matches each film to TMDB (adding films that aren't loaded yet, with posters), and saves the times with
their format (IMAX, Dolby Cinema, 70mm…). It runs every other day: 8 theaters × 15 runs ≈ 120 searches a
month, inside SerpApi's free 250. Times AMC drops are removed unless a group is already on them.
After a clean run the film list follows the showtimes (`refresh_movie_list()`): films playing at our
AMCs are listed, most showtimes first, and films with no upcoming times drop off unless a group is going.

On a film's page you pick a day and **tap one of AMC's times** to see who's going then, start a group at that time, or buy on AMC.
In the start-a-group form the times are buttons too. If a time
isn't listed (a film Google doesn't show, or the sync hasn't run), they can still type it ("7:30pm",
"19:30", "730p"). Either way `create_group_at()` checks the time is 5 minutes to 14 days out and the film
is in theaters, and reuses the showtime row for the same film, theater and minute, so groups for the same
screening sit together. The demo backend makes up sample times.

**Buying tickets** opens the theater's showtimes page on amctheatres.com (`src/lib/amc.ts`). Phones with the
AMC app installed usually open those links in the app; otherwise they open in the browser. AMC has no public
link to a single showtime, so you tap the time again there.

To use Supabase, copy `.env.example` to `.env` and fill in the project URL and anon key.

## Screens

| Route | Screen |
|---|---|
| `(tabs)/index` | Movies: pick your AMC (remembered) or all, the films playing there, groups forming tonight |
| `movie/[id]` | Movie detail: day picker, that day's AMC showtimes by theater (yours first); tap a time for its groups, start one, or buy on AMC; groups going that day |
| `showtime/[id]` | Groups for one showtime (start button prefills theater and time) |
| `group/[id]` | Group page: join or request, buy on AMC, seats, realtime chat, invite friends, make private/public (host), approve requests, block, report, leave |
| `group/new` | Start a group: AMC theater, day, tap a real showtime (or type one), size, private (friends) or public, open or approval, note |
| `signup` | Sign up or sign in with email, no password: email, emailed 6-digit code, name (modal) |
| `(tabs)/profile` | Profile, your email (only you see it), AMC Stubs tier, top 4 films, safety, sign out |
| `(tabs)/groups` | My Groups |
| `(tabs)/friends` | Friends, each with their upcoming groups and a one-tap Join; friend requests |
| `friends/add` | Your friend link: text it, copy it, or make a new one |
| `add/[code]` | Someone's friend link: one tap to add them (signs you up first if needed) |
| `invite/[code]` | Private group invite link |

## Supabase setup

1. `supabase db push` applies `supabase/migrations/` (`0001_init.sql` … `0007_movie_list_from_showtimes.sql`).
2. Load `supabase/seed.sql` (8 Manhattan AMC theaters; safe to run again) and `supabase/movies.sql` (the films now playing).
   To refresh the films: `node scripts/fetch-tmdb.mjs`, then `node scripts/movies-sql.mjs`, then run the
   new `movies.sql` again. Films that dropped off the list are hidden, not deleted.
3. **Email sign-in codes.** In **Authentication → Sign In / Providers → Email**, keep Email on. Then:
   - **Emails → Templates**: in both **Magic Link** and **Confirm signup**, put the code in the message,
     e.g. `Your PlusOne code is {{ .Token }}`. (The default templates send a link, and the app asks for a code.)
   - **Emails → SMTP Settings**: Supabase's built-in mailer only sends to your own project team's addresses,
     a few per hour, so friends wouldn't get codes. Connect a mail service; free tiers are enough:
     **Brevo** (300 emails/day, can send from a verified personal address) or **Resend** (3,000/month,
     needs a domain you own). Emails from a personal address are more likely to land in spam.
   - **Rate Limits**: raise "emails sent per hour" if many friends sign up at once.
4. **Real showtimes** (optional; without it hosts type times). Needs a free SerpApi account (verify your
   phone there) and your TMDB read access token.
   ```bash
   supabase secrets set SERPAPI_KEY=... TMDB_READ_ACCESS_TOKEN=... CRON_SECRET=$(openssl rand -hex 24)
   ```
   ```bash
   supabase functions deploy sync-showtimes --no-verify-jwt
   ```
   (`--no-verify-jwt` because the function checks `CRON_SECRET` itself.) Run it once by hand to fill
   the table; it answers with the count per theater and any film it couldn't match:
   ```bash
   curl -X POST https://<project-ref>.supabase.co/functions/v1/sync-showtimes -H "Authorization: Bearer <CRON_SECRET>"
   ```
   Then schedule it every other day. In **Database → Extensions** turn on `pg_cron` and `pg_net`, store the
   secret in Vault, and add the job in the SQL editor:
   ```sql
   select vault.create_secret('<CRON_SECRET>', 'sync_showtimes_secret');
   select cron.schedule('sync-showtimes', '17 10 */2 * *', $$
     select net.http_post(
       url := 'https://<project-ref>.supabase.co/functions/v1/sync-showtimes',
       headers := jsonb_build_object('Authorization', 'Bearer ' ||
         (select decrypted_secret from vault.decrypted_secrets where name = 'sync_showtimes_secret')),
       timeout_milliseconds := 120000);
   $$);
   ```
   Each theater is searched at most once every 36 hours, however often it's called; `{"force": true}` in the
   body overrides that, `{"theater": "amc-empire-25"}` syncs one. `showtime_syncs` logs every run.

Accounts are an email and a name, no password: each sign-in emails a 6-digit code (Supabase email OTP), so
there's nothing to forget or reset. Nobody's email is shown to anyone. There's no ID check; the Persona ID +
selfie flow can be brought back from git history (`supabase/functions/persona-*`).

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

`test:db` runs 100 schema and RLS checks on a plain local Postgres, using a stub of Supabase's `auth` schema.
It covers the account gate (signed in with a name), capacity, private invite codes, approvals, seat format, blocking, reports,
host handoff, friend requests, friend links (reset, blocked, signed out), friends seeing and joining private groups, invites, and
switching a group between private and public, pruning synced showtimes, and the film list following them.

```bash
npm run test:sync
```

Unit tests for the showtime sync: Google's day labels, times and format names (from a real SerpApi
result in `fixture.lincoln-square.json`), and matching Google's film names to TMDB.

```bash
npx expo export -p web
```

```bash
node e2e/smoke.web.js
```

The smoke test needs the export served at `BASE_URL` (default `http://localhost:8099`) with an SPA fallback.
It clicks through browse, join, sign-up, chat, seat, report and start-a-group (tapping a showtime) on the demo backend.
