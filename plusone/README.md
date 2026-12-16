# PlusOne

Find people to see a movie with. US AMC, Regal, Cinemark and Alamo Drafthouse theaters.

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

**Real times, from Google.** The `sync-showtimes` Edge Function searches Google for each theater's
showtimes through [SerpApi](https://serpapi.com/showtimes-results) (one search returns about a week),
matches each film to TMDB (adding films that aren't loaded yet, with posters), and saves the times with
their format (IMAX, Dolby Cinema, 70mm…), in the theater's own time zone. Times the theater drops are removed
unless a group is already on them.

**Which theaters.** Every US AMC (519), Regal (401), Cinemark (278) and Alamo Drafthouse (39) is loaded
(`supabase/theaters.sql`, `theaters.chain`). The same Google search works for every chain. Only theaters people use
are searched: the 8 Manhattan ones (`always_sync`) plus any theater someone picked or starred in the last 7 days.
The first time someone picks a theater, `note_theater_pick()` asks the function to fetch it right away
(times show up in about a minute). pg_cron calls it hourly; each theater is searched at most once every
36 hours. SerpApi's free plan is 250 searches a month: the function counts its searches and stops
searching newly picked theaters once the month's budget (`SERPAPI_MONTHLY_BUDGET`, default 240) minus
what the Manhattan eight still need (about 8 every 2 days) is used.

**Near you.** On Movies you enter a ZIP and pick chains (All, or any mix of AMC, Regal, Cinemark, Alamo;
both kept on the device) and get the 10 nearest of those theaters as one list, closest first
(`nearest_theaters()`, straight-line miles from the ZIP's centroid; `supabase/zips.sql` has every US ZIP
from the Census Gazetteer). Pick one, or all ten. Film pages and the start-a-group form only show
theaters near you. Showtimes are split by format, premium first (IMAX, Dolby Cinema, RPX, XD, PRIME, 4DX,
ScreenX…, Standard last), like the AMC app.
After a clean run the film list follows the showtimes (`refresh_movie_list()`): films playing at our
theaters are listed, most showtimes first, and films with no upcoming times drop off unless a group is going.

On a film's page you pick a day and **tap one of the listed times** to see who's going then, start a group at that time, or buy tickets.
In the start-a-group form the times are buttons too. If a time
isn't listed (a film Google doesn't show, or the sync hasn't run), they can still type it ("7:30pm",
"19:30", "730p"). Either way `create_group_at()` checks the time is 5 minutes to 14 days out and the film
is in theaters, and reuses the showtime row for the same film, theater and minute, so groups for the same
screening sit together. The demo backend makes up sample times.

**Buying tickets** opens the theater's own page on its chain's site (amctheatres.com, regmovies.com,
cinemark.com, drafthouse.com; `src/lib/chains.ts`), or a Fandango search if a theater has no link. Phones
with the chain's app installed usually open those links in the app; otherwise they open in the browser. No
chain has a public link to a single showtime, so you tap the time again there.

To use Supabase, copy `.env.example` to `.env` and fill in the project URL and anon key.

## Screens

| Route | Screen |
|---|---|
| `(tabs)/(home)/index` | Movies: pick chains and your theater (remembered) or all, star favorites (listed first), the films playing there, groups forming tonight |
| `(tabs)/(home)/movie/[id]` | Movie detail (tab bar stays; the film's bar locks at the top as you scroll): day picker (shows before 4am count as the night before), that day's showtimes by theater (yours first); tap a time for its groups, start one, or buy on the chain's site; groups going that day |
| `showtime/[id]` | Groups for one showtime (start button prefills theater and time) |
| `group/[id]` | Group page: join or request, buy tickets, seats, realtime chat, invite friends, make private/public (host), approve requests, block, report, leave |
| `group/new` | Start a group: from a tapped showtime the film, theater and time come as a summary (Change to pick another); otherwise theater, day, a real showtime (or type one). Then size (a 2–8 slider), private (friends) or public, open or approval, note |
| `signup` | Sign up or sign in with email, no password: email, emailed 6-digit code, name (modal) |
| `(tabs)/profile` | Profile, your email (only you see it), movies seen (past groups you went with), AMC Stubs tier, top 4 films, safety, sign out |
| `(tabs)/groups` | My Groups: invites from friends and requests to join groups you host (the tab's badge), then your groups |
| `(tabs)/chats` | Chats: one-on-one chats with friends, newest first, unread dots, search (names, @usernames, messages, friends not yet messaged); compose icon for a new message. Group chats stay on each group's page |
| `chat/dm/[id]` | A chat with a friend, live (realtime) and marked read when open |
| `(tabs)/friends` | Friends, each with their upcoming groups and a one-tap Join; friend requests (the tab's badge); Message a friend |
| `friends/add` | Add a friend by @username, or text / copy / renew your friend link |
| `add/[code]` | Someone's friend link: one tap to add them (signs you up first if needed) |
| `invite/[code]` | Private group invite link |

## Supabase setup

1. `supabase db push` applies `supabase/migrations/` (`0001_init.sql` … `0011_theater_chains.sql`).
2. Load `supabase/seed.sql` (8 Manhattan AMC theaters; safe to run again), `supabase/theaters.sql` (every US AMC, Regal, Cinemark and Alamo),
   `supabase/zips.sql` (ZIP centroids, about 1 MB) and `supabase/movies.sql` (the films now playing).
   `theaters.sql` and `zips.sql` come from `node scripts/theaters-sql.mjs <amc_theatres_us.geojson> <2024_Gaz_zcta_national.txt> regal_theaters.geojson cinemark.geojson alamo_drafthouse_us.geojson`
   (All the Places' spider output for each chain and the Census ZCTA gazetteer).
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
4. **Google sign-in.** In [Google Cloud Console](https://console.cloud.google.com): create a project, then
   **Google Auth Platform → Get started** (app name PlusOne, your email, audience External). Under **Clients →
   Create client**, type Web application, add `https://<your-site>` to Authorized JavaScript origins and
   `https://<project-ref>.supabase.co/auth/v1/callback` to Authorized redirect URIs. Copy the client ID and
   secret into Supabase **Authentication → Sign In / Providers → Google** and turn it on. In **Audience**,
   **Publish app** so anyone can sign in (name, email and photo need no Google review). Phones come back on
   `plusone://`, which must be in **URL Configuration → Redirect URLs**.
5. **Real showtimes** (optional; without it hosts type times). Needs a free SerpApi account (verify your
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
   Then schedule it hourly (cheap: it only searches theaters that are due). In **Database → Extensions**
   turn on `pg_cron` and `pg_net`, store the secret and the function's URL in Vault (picking a theater
   uses both), and add the job in the SQL editor:
   ```sql
   select vault.create_secret('<CRON_SECRET>', 'sync_showtimes_secret');
   select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/sync-showtimes', 'sync_showtimes_url');
   select cron.schedule('sync-showtimes', '17 * * * *', $$
     select net.http_post(
       url := 'https://<project-ref>.supabase.co/functions/v1/sync-showtimes',
       headers := jsonb_build_object('Authorization', 'Bearer ' ||
         (select decrypted_secret from vault.decrypted_secrets where name = 'sync_showtimes_secret')),
       timeout_milliseconds := 120000);
   $$);
   ```
   Each theater is searched at most once every 36 hours, however often it's called; `{"force": true}` in the
   body overrides that, `{"theater": "amc-empire-25"}` syncs one. `showtime_syncs` logs every run, and the
   function's answer includes `searches_this_month`.

Sign-in starts with **Continue with Google** (then just pick a username; first name and last initial come
from Google and can be edited) or **Continue with email**. Either way: no password.
Email accounts are a name, a username and an email. Email sign-up is one form (first name, last name,
username with a live availability check, email); the name and username are sent along with the email
request, and the database applies them when the email is confirmed (`apply_signup_profile`), by the
6-digit code or the link in the same email, so confirming lands you in the app. Usernames are
3–20 lower-case letters, digits, `_` or `.`, unique, and unclaimed until the email is confirmed. Signing
in later is email + code. Friends can add you by username (exact match only, `find_user()`) or with
your friend link, so there's nothing to forget or reset. Nobody's email is shown to anyone. There's no ID check; the Persona ID +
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
npm run test:e2ee   # chat encryption: recipients open it, others and tampering can't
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
It clicks through browse, join, sign-up, chat, seat, report, start-a-group (tapping a showtime, the size slider), the Chats tab and direct messages on the demo backend.
