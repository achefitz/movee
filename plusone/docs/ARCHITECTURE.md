# PlusOne v1: data model and structure

## Shape of the system

```
Expo app ──(supabase-js, RLS)──▶ Supabase Postgres
   │                              ▲   ▲
   │ realtime (messages)          │   │ upsert every 30 min (pg_cron)
   │                              │   └── edge fn: sync-showtimes ◀── showtime provider (AMC NYC)
   └─ hosted ID flow ─▶ Persona ──┘ webhook ─▶ edge fn: persona-webhook (sets verified, 18+)
```

* The app never calls the showtime provider directly. Showtimes are pulled into
  Postgres on a schedule, so groups can reference a stable `showtimes.id`, API keys
  stay on the server and browsing is one query.
* All writes that have rules (join, leave, approve, create) go through
  `security definer` Postgres functions. Clients cannot insert into `groups` or
  `group_members` directly, so capacity, verification and block rules can't be
  skipped.
* Verification state is written only by the service role (the Persona webhook).
  A client cannot mark itself verified.

## Tables

| Table | What it holds | Notes |
|---|---|---|
| `profiles` | first name, last initial, avatar colour, AMC Stubs tier, top 4 films, `verification_status` | 1:1 with `auth.users`. Phone stays in `auth.users` and is never exposed. Name comes from the ID check. |
| `verifications` | provider (`persona` / `stripe_identity`), provider ref, status, failure reason | Service role writes only. No birthdate stored, just the 18+ outcome. |
| `theaters` | AMC NYC theatres: name, neighbourhood, address, lat/lng, ticket URL | `provider_id` unique, for upserts. |
| `movies` | title, genre, MPAA rating, runtime, poster URL, fallback gradient colours | `provider_id` unique. |
| `showtimes` | movie, theatre, `starts_at`, format (IMAX, Dolby…), `purchase_url`, sold out | The AMC deep link lives here. |
| `groups` | showtime, host, `visibility` public/private, `join_mode` open/approval, capacity 2–8, note, `invite_code`, `cancelled_at` | Private = the host's friends see it and can join. `invite_code` is not selectable; members get it from `group_invite_code()`. |
| `group_members` | group, user, `status` pending/approved/declined/left/removed, `seat` | Host is a member too. A seat is checked against a pattern like `G10`. |
| `messages` | group, user, kind text/system, body, time | Realtime enabled. |
| `blocks` | blocker, blocked | Hides messages and stops the two people from being in a group together. |
| `friendships` | requester, addressee, status pending/accepted | One row per pair. Changed only through RPCs; blocking deletes it. |
| `group_invites` | group, invited user, invited by | A member invites their own friends; invited people join without approval. |
| `phone_hashes` | user, SHA-256 of their confirmed phone number (E.164) | Kept in sync from `auth.users` by a trigger. No read policy: only `match_contacts()` uses it. |
| `reports` | reporter, reported user, group, message, reason, details, status | Reporter can insert; only moderators read. |

## Row-level security summary

* Catalog tables (`movies`, `theaters`, `showtimes`): anyone can read, including
  signed-out users, so browsing works before sign-up.
* `groups`: you can read public, not-cancelled groups, plus any group you're in,
  private groups hosted by a friend, and groups you were invited to. Anyone else needs
  the invite link.
* `friendships`: you see the rows you're part of. `group_invites`: invites to you, and
  the invites in groups you're in.
* `group_members`: you can see approved members of groups you can see, plus your own
  row. Hosts also see pending requests. Members can update only their own `seat`.
* `messages`: approved members only, minus people you've blocked. Sending
  requires being verified and an approved member.
* `rpc`: `create_group`, `join_group`, `respond_to_request`, `leave_group`,
  `preview_invite`, `block_user`, `send_friend_request`, `respond_to_friend_request`,
  `remove_friend`, `match_contacts`, `invite_to_group`, `set_group_visibility`,
  `group_invite_code`.

## Contacts

The app reads names and numbers from the phone (expo-contacts), normalizes each number to
E.164, and hashes it with SHA-256 on the device. Only hashes go to `match_contacts()`, which
returns only the ones that belong to PlusOne users, minus blocked people. Phone numbers are a
small space, so a hash alone doesn't make a number secret: what protects people is that
`phone_hashes` can't be read and lookups are capped at 2,000 per call. Only numbers confirmed
by SMS count, so nobody can claim someone else's number.

## Folder structure

```
plusone/
├─ src/
│  ├─ app/                       Expo Router: every file is a screen
│  │  ├─ _layout.tsx             fonts, providers, root stack
│  │  ├─ (tabs)/_layout.tsx      Movies · My Groups · Friends · Profile
│  │  ├─ (tabs)/index.tsx        Movies (home)
│  │  ├─ (tabs)/groups.tsx
│  │  ├─ (tabs)/friends.tsx
│  │  ├─ (tabs)/profile.tsx
│  │  ├─ movie/[id].tsx          Movie detail: days, theatres, showtime chips
│  │  ├─ showtime/[id].tsx       Groups for one showtime
│  │  ├─ group/[id].tsx          Group page, seats, chat, block/report/leave
│  │  ├─ group/new.tsx           Start a group (?showtimeId=)
│  │  ├─ friends/add.tsx         Add friends from contacts
│  │  ├─ invite/[code].tsx       Private group invite link
│  │  └─ verify.tsx              Phone, then ID and selfie, then review (modal)
│  ├─ components/                UI kit matching the prototype
│  ├─ data/
│  │  ├─ backend.ts              Backend interface the screens use
│  │  ├─ supabaseBackend.ts      Real implementation
│  │  ├─ mockBackend.ts          In-memory demo (no keys needed)
│  │  ├─ index.ts                picks one from env
│  │  └─ hooks.ts                React Query hooks
│  └─ lib/                       theme, types, time (NYC), verification gate, phone, contacts
├─ supabase/
│  ├─ migrations/0001_init.sql   schema, RLS, functions, realtime
│  ├─ migrations/0002_friends.sql friends, contact matching, friends-first private groups
│  ├─ seed.sql                   AMC NYC theatres
│  └─ functions/
│     ├─ persona-start/          creates an inquiry, returns hosted-flow link
│     ├─ persona-webhook/        verifies signature, checks 18+, marks verified
│     └─ sync-showtimes/         provider adapter → upsert movies/showtimes
└─ docs/ARCHITECTURE.md
```

## Decisions worth revisiting

* **Persona over Stripe Identity.** Both do document plus selfie and return a
  birthdate. Persona's hosted flow opens in the browser, so the app keeps working
  in Expo Go with no native SDK. Persona also has templates for phone, ID and selfie
  if we later want it to own the phone step too. Only the two edge functions need to
  change to swap providers.
* **Phone step uses Supabase Auth phone OTP.** It is both sign-in and the
  first verification step. Twilio or MessageBird is set up in Supabase Auth.
* **Showtime data.** AMC's own API needs vendor approval. `sync-showtimes` has a
  provider interface, so we can start with a licensed aggregator and switch to
  AMC's later. Store each showtime's `purchase_url` from the provider. Opening it
  with `Linking.openURL` lets the AMC app's universal links take over when it is
  installed.
* **One group per showtime per person.** `create_group` and `join_group` refuse a
  second group for the same showtime.
