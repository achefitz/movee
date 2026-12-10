-- What the migrations expect from the platform, on plain Postgres (Neon, or a local one).
-- Supabase used to provide this: the `anon` / `authenticated` roles that RLS policies name,
-- `auth.users` and `auth.uid()`, pgcrypto in `extensions`, and the realtime publication.
-- Safe to run again: `npm run db:migrate` runs it before every migration.
--
-- How requests run (server/db.ts): the server connects as the database owner, then for each
-- request opens a transaction, switches to `authenticated` (or `anon` when signed out) and sets
-- `request.jwt.claim.sub` to the user's id. RLS and the functions then work exactly as tested.

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
-- The server's own login role has to be able to switch into them.
do $$ begin
  execute format('grant anon, authenticated to %I', current_user);
end $$;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create schema if not exists auth;

-- Accounts. Only the server (the owner role) reads this; anon/authenticated have no grants.
-- `phone` columns are what the older migrations were written against; they stay empty.
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  password_hash text,
  phone text,
  phone_confirmed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists users_email on auth.users (lower(email));

-- Sign-in sessions. Only the SHA-256 of each token is stored.
create table if not exists auth.sessions (
  token_hash text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists sessions_user on auth.sessions (user_id);

create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

grant usage on schema public, auth, extensions to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
-- Supabase grants table rights to these roles by default and lets RLS decide; same here.
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;

-- 0001/0002 add tables to it. Nothing subscribes (chat polls), but the migrations stay as they are.
do $$ begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end $$;

create table if not exists public.schema_migrations (
  name text primary key,
  applied_at timestamptz not null default now()
);
revoke all on public.schema_migrations from anon, authenticated;
