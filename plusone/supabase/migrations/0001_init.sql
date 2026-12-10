-- PlusOne v1 schema: catalog, groups, chat, safety.
-- Rules that matter (verification, capacity, blocks) are enforced here, not in the app.

create extension if not exists pgcrypto with schema extensions;

create type public.verification_status as enum ('unverified', 'pending', 'verified', 'rejected');
create type public.group_visibility as enum ('public', 'private');
create type public.join_mode as enum ('open', 'approval');
create type public.member_status as enum ('pending', 'approved', 'declined', 'left', 'removed');
create type public.report_reason as enum ('harassment', 'unsafe', 'spam', 'fake_profile', 'no_show', 'other');

-- ───────────────────────── People ─────────────────────────

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  first_name text not null default '' check (char_length(first_name) <= 40),
  last_initial text check (char_length(last_initial) <= 1),
  avatar_color text not null default '#ff6a4d' check (avatar_color ~ '^#[0-9a-fA-F]{6}$'),
  amc_stubs_tier text check (amc_stubs_tier in ('insider', 'premiere', 'a_list')),
  top_movie_ids uuid[] not null default '{}' check (cardinality(top_movie_ids) <= 4),
  verification_status public.verification_status not null default 'unverified',
  verified_at timestamptz,
  created_at timestamptz not null default now()
);

-- Written only by the service role (Persona / Stripe Identity webhook).
create table public.verifications (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  provider text not null check (provider in ('persona', 'stripe_identity')),
  provider_ref text not null unique,
  status public.verification_status not null default 'pending',
  failure_reason text,
  updated_at timestamptz not null default now()
);

create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

-- ───────────────────────── Catalog (synced from the showtime provider) ─────────────────────────

create table public.theaters (
  id uuid primary key default gen_random_uuid(),
  provider_id text not null unique,
  name text not null,
  neighborhood text not null,
  address text,
  lat double precision,
  lng double precision,
  ticket_url text
);

create table public.movies (
  id uuid primary key default gen_random_uuid(),
  provider_id text not null unique,
  title text not null,
  genre text,
  mpaa_rating text,
  runtime_min int,
  poster_url text,
  backdrop_url text,
  is_rerelease boolean not null default false,
  color_a text not null default '#24232c',
  color_b text not null default '#ff6a4d',
  release_date date
);

create table public.showtimes (
  id uuid primary key default gen_random_uuid(),
  provider_id text not null unique,
  movie_id uuid not null references public.movies (id) on delete cascade,
  theater_id uuid not null references public.theaters (id) on delete cascade,
  starts_at timestamptz not null,
  format text not null default 'Standard',
  purchase_url text,
  is_sold_out boolean not null default false
);
create index showtimes_movie_time on public.showtimes (movie_id, starts_at);
create index showtimes_theater_time on public.showtimes (theater_id, starts_at);

-- ───────────────────────── Groups and chat ─────────────────────────

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  showtime_id uuid not null references public.showtimes (id) on delete cascade,
  host_id uuid not null references public.profiles (id) on delete cascade,
  visibility public.group_visibility not null default 'public',
  join_mode public.join_mode not null default 'open',
  capacity smallint not null check (capacity between 2 and 8),
  tags text[] not null default '{}' check (cardinality(tags) <= 5),
  note text check (char_length(note) <= 280),
  invite_code text unique,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  check ((visibility = 'private') = (invite_code is not null))
);
create index groups_showtime on public.groups (showtime_id) where cancelled_at is null;

create table public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  status public.member_status not null,
  seat text check (seat ~ '^[A-Z]{1,2}[0-9]{1,2}$'),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index group_members_user on public.group_members (user_id, status);

create table public.messages (
  id bigint generated always as identity primary key,
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  kind text not null default 'text' check (kind in ('text', 'system')),
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index messages_group_time on public.messages (group_id, created_at);

create table public.reports (
  id bigint generated always as identity primary key,
  reporter_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  reported_user_id uuid not null references public.profiles (id) on delete cascade,
  group_id uuid references public.groups (id) on delete set null,
  message_id bigint references public.messages (id) on delete set null,
  reason public.report_reason not null,
  details text check (char_length(details) <= 1000),
  status text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  created_at timestamptz not null default now()
);

-- ───────────────────────── Helpers (security definer, so policies don't recurse) ─────────────────────────

create function public.is_verified(uid uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = uid and verification_status = 'verified');
$$;

create function public.member_status_in(gid uuid, uid uuid default auth.uid()) returns public.member_status
language sql stable security definer set search_path = '' as $$
  select status from public.group_members where group_id = gid and user_id = uid;
$$;

create function public.is_host(gid uuid, uid uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.groups where id = gid and host_id = uid);
$$;

-- True if uid and any approved member of gid have blocked each other in either direction.
create function public.blocked_in_group(gid uuid, uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_members m
    join public.blocks b
      on (b.blocker_id = uid and b.blocked_id = m.user_id)
      or (b.blocked_id = uid and b.blocker_id = m.user_id)
    where m.group_id = gid and m.status = 'approved'
  );
$$;

-- New auth user → profile row.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ───────────────────────── Row-level security ─────────────────────────

alter table public.profiles enable row level security;
alter table public.verifications enable row level security;
alter table public.blocks enable row level security;
alter table public.theaters enable row level security;
alter table public.movies enable row level security;
alter table public.showtimes enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.messages enable row level security;
alter table public.reports enable row level security;

-- Catalog: readable by everyone, writable only by the service role.
create policy "catalog read" on public.theaters for select to anon, authenticated using (true);
create policy "catalog read" on public.movies for select to anon, authenticated using (true);
create policy "catalog read" on public.showtimes for select to anon, authenticated using (true);

-- Profiles: signed-in users see public fields; you edit only your own, never verification columns.
create policy "profiles read" on public.profiles for select to authenticated using (true);
create policy "profiles update own" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
revoke update on public.profiles from authenticated;
grant update (avatar_color, amc_stubs_tier, top_movie_ids) on public.profiles to authenticated;

create policy "verification read own" on public.verifications for select to authenticated
  using (user_id = auth.uid());

create policy "blocks read own" on public.blocks for select to authenticated using (blocker_id = auth.uid());
create policy "blocks delete own" on public.blocks for delete to authenticated using (blocker_id = auth.uid());

-- Groups: public ones, plus any you belong to or host. Writes go through RPCs.
create policy "groups read" on public.groups for select to authenticated using (
  (visibility = 'public' and cancelled_at is null)
  or host_id = auth.uid()
  or public.member_status_in(id) in ('approved', 'pending')
);
create policy "groups host update" on public.groups for update to authenticated
  using (host_id = auth.uid()) with check (host_id = auth.uid());
revoke update on public.groups from authenticated;
grant update (note, tags, join_mode) on public.groups to authenticated;

-- Members: approved members of visible groups, your own row, and pending requests if you host.
create policy "members read" on public.group_members for select to authenticated using (
  user_id = auth.uid()
  or (status = 'approved' and exists (select 1 from public.groups g where g.id = group_id))
  or public.is_host(group_id)
);
create policy "members set own seat" on public.group_members for update to authenticated
  using (user_id = auth.uid() and status = 'approved') with check (user_id = auth.uid());
revoke update on public.group_members from authenticated;
grant update (seat) on public.group_members to authenticated;

-- Chat: approved members only, minus people you've blocked.
create policy "messages read" on public.messages for select to authenticated using (
  public.member_status_in(group_id) = 'approved'
  and not exists (select 1 from public.blocks b where b.blocker_id = auth.uid() and b.blocked_id = user_id)
);
create policy "messages send" on public.messages for insert to authenticated with check (
  user_id = auth.uid()
  and kind = 'text'
  and public.is_verified()
  and public.member_status_in(group_id) = 'approved'
);

create policy "reports create" on public.reports for insert to authenticated
  with check (reporter_id = auth.uid());

-- ───────────────────────── RPCs ─────────────────────────

create function public.create_group(
  p_showtime_id uuid,
  p_capacity int,
  p_join_mode public.join_mode,
  p_visibility public.group_visibility,
  p_tags text[],
  p_note text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if not public.is_verified() then raise exception 'verification_required'; end if;
  if not exists (select 1 from public.showtimes where id = p_showtime_id and starts_at > now()) then
    raise exception 'showtime_unavailable';
  end if;
  if exists (
    select 1 from public.group_members m join public.groups g on g.id = m.group_id
    where m.user_id = auth.uid() and m.status in ('approved', 'pending')
      and g.showtime_id = p_showtime_id and g.cancelled_at is null
  ) then raise exception 'already_in_group_for_showtime'; end if;

  insert into public.groups (showtime_id, host_id, visibility, join_mode, capacity, tags, note, invite_code)
  values (
    p_showtime_id, auth.uid(), p_visibility, p_join_mode, p_capacity, coalesce(p_tags, '{}'),
    nullif(trim(p_note), ''),
    case when p_visibility = 'private' then encode(extensions.gen_random_bytes(6), 'hex') end
  ) returning id into v_id;

  insert into public.group_members (group_id, user_id, status) values (v_id, auth.uid(), 'approved');
  if nullif(trim(p_note), '') is not null then
    insert into public.messages (group_id, user_id, body) values (v_id, auth.uid(), trim(p_note));
  end if;
  return v_id;
end $$;

-- Returns the caller's resulting status: 'approved' (open group) or 'pending' (approval group).
create function public.join_group(p_group_id uuid, p_invite_code text default null)
returns public.member_status
language plpgsql security definer set search_path = '' as $$
declare
  g public.groups;
  v_existing public.member_status;
  v_count int;
  v_status public.member_status;
begin
  if not public.is_verified() then raise exception 'verification_required'; end if;

  select * into g from public.groups where id = p_group_id and cancelled_at is null for update;
  if not found then raise exception 'group_not_found'; end if;
  if g.visibility = 'private' and g.invite_code is distinct from p_invite_code then
    raise exception 'group_not_found';
  end if;
  if not exists (select 1 from public.showtimes where id = g.showtime_id and starts_at > now()) then
    raise exception 'showtime_started';
  end if;

  v_existing := public.member_status_in(p_group_id);
  if v_existing in ('approved', 'pending') then return v_existing; end if;
  if v_existing in ('declined', 'removed') then raise exception 'cannot_join'; end if;
  -- Deliberately the same error as above: don't reveal who blocked whom.
  if public.blocked_in_group(p_group_id, auth.uid()) then raise exception 'cannot_join'; end if;
  if exists (
    select 1 from public.group_members m join public.groups g2 on g2.id = m.group_id
    where m.user_id = auth.uid() and m.status in ('approved', 'pending')
      and g2.showtime_id = g.showtime_id and g2.cancelled_at is null
  ) then raise exception 'already_in_group_for_showtime'; end if;

  select count(*) into v_count from public.group_members where group_id = p_group_id and status = 'approved';
  if v_count >= g.capacity then raise exception 'group_full'; end if;

  v_status := case when g.join_mode = 'open' then 'approved' else 'pending' end;
  insert into public.group_members (group_id, user_id, status) values (p_group_id, auth.uid(), v_status)
  on conflict (group_id, user_id) do update set status = excluded.status, seat = null, joined_at = now();

  if v_status = 'approved' then
    insert into public.messages (group_id, user_id, kind, body)
    select p_group_id, auth.uid(), 'system', p.first_name || ' joined the group'
    from public.profiles p where p.id = auth.uid();
  end if;
  return v_status;
end $$;

create function public.respond_to_request(p_group_id uuid, p_user_id uuid, p_approve boolean)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.groups;
  v_count int;
begin
  select * into g from public.groups where id = p_group_id for update;
  if g.host_id is distinct from auth.uid() then raise exception 'not_host'; end if;
  if public.member_status_in(p_group_id, p_user_id) is distinct from 'pending' then
    raise exception 'no_pending_request';
  end if;
  if p_approve then
    select count(*) into v_count from public.group_members where group_id = p_group_id and status = 'approved';
    if v_count >= g.capacity then raise exception 'group_full'; end if;
    if public.blocked_in_group(p_group_id, p_user_id) then raise exception 'cannot_join'; end if;
  end if;
  update public.group_members
     set status = case when p_approve then 'approved'::public.member_status else 'declined' end
   where group_id = p_group_id and user_id = p_user_id;
end $$;

-- Leaving as host hands the group to the longest-standing member, or cancels it if empty.
create function public.leave_group(p_group_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.groups;
  v_next uuid;
begin
  select * into g from public.groups where id = p_group_id for update;
  update public.group_members set status = 'left', seat = null
   where group_id = p_group_id and user_id = auth.uid() and status in ('approved', 'pending');
  if not found then return; end if;

  insert into public.messages (group_id, user_id, kind, body)
  select p_group_id, auth.uid(), 'system', p.first_name || ' left the group'
  from public.profiles p where p.id = auth.uid();

  if g.host_id = auth.uid() then
    select user_id into v_next from public.group_members
     where group_id = p_group_id and status = 'approved' order by joined_at limit 1;
    if v_next is null then
      update public.groups set cancelled_at = now() where id = p_group_id;
    else
      update public.groups set host_id = v_next where id = p_group_id;
    end if;
  end if;
end $$;

create function public.block_user(p_user_id uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.blocks (blocker_id, blocked_id) values (auth.uid(), p_user_id) on conflict do nothing;
$$;

-- What an invite link shows before you join a private group.
create function public.preview_invite(p_code text)
returns table (group_id uuid, showtime_id uuid, host_first_name text, member_count int, capacity smallint)
language sql stable security definer set search_path = '' as $$
  select g.id, g.showtime_id, p.first_name,
         (select count(*)::int from public.group_members m where m.group_id = g.id and m.status = 'approved'),
         g.capacity
  from public.groups g join public.profiles p on p.id = g.host_id
  where g.invite_code = p_code and g.cancelled_at is null;
$$;

revoke execute on all functions in schema public from anon, public;
grant execute on function
  public.create_group, public.join_group, public.respond_to_request, public.leave_group,
  public.block_user, public.preview_invite, public.is_verified,
  -- used inside RLS policies, so the querying role needs them too
  public.member_status_in, public.is_host, public.blocked_in_group
to authenticated;

-- ───────────────────────── Realtime ─────────────────────────

alter publication supabase_realtime add table public.messages, public.group_members;
