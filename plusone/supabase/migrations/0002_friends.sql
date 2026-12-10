-- Friends, contact matching, and friends-first private groups.
--
-- Private groups: the host's friends see them (Friends tab) and can join without a link;
-- members can invite their own friends; anyone else needs the invite link. A host can switch
-- a group between private and public at any time.

create type public.friend_status as enum ('pending', 'accepted');

-- ───────────────────────── Phone hashes (contact matching) ─────────────────────────

-- SHA-256 of each user's confirmed phone number in E.164 form ("+12125550123"). No policies:
-- nobody can read this table directly, only match_contacts() below can.
-- The hash is not secret protection on its own (phone numbers are guessable); what protects
-- people is that the table is unreadable and lookups only return matches for numbers you send.
create table public.phone_hashes (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  hash text not null unique check (hash ~ '^[0-9a-f]{64}$')
);
alter table public.phone_hashes enable row level security;

create function public.phone_hash(p_phone text) returns text
language sql immutable set search_path = '' as $$
  select encode(extensions.digest('+' || regexp_replace(p_phone, '\D', '', 'g'), 'sha256'), 'hex');
$$;

-- Keep phone_hashes in step with auth.users. Only confirmed numbers count, so nobody can
-- claim someone else's number by typing it in.
create function public.sync_phone_hash() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.phone is null or new.phone = '' or new.phone_confirmed_at is null then
    delete from public.phone_hashes where user_id = new.id;
  else
    insert into public.phone_hashes (user_id, hash) values (new.id, public.phone_hash(new.phone))
    on conflict (user_id) do update set hash = excluded.hash;
  end if;
  return new;
end $$;
create trigger on_auth_user_phone after insert or update of phone, phone_confirmed_at on auth.users
  for each row execute function public.sync_phone_hash();

-- ───────────────────────── Friendships ─────────────────────────

create table public.friendships (
  requester_id uuid not null references public.profiles (id) on delete cascade,
  addressee_id uuid not null references public.profiles (id) on delete cascade,
  status public.friend_status not null default 'pending',
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  primary key (requester_id, addressee_id),
  check (requester_id <> addressee_id)
);
-- One row per pair, whichever direction it was sent.
create unique index friendships_pair on public.friendships
  (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index friendships_addressee on public.friendships (addressee_id, status);
alter table public.friendships enable row level security;
create policy "friendships read own" on public.friendships for select to authenticated
  using (auth.uid() in (requester_id, addressee_id));

create function public.is_friend(other uuid, uid uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.friendships
    where status = 'accepted'
      and ((requester_id = uid and addressee_id = other) or (requester_id = other and addressee_id = uid))
  );
$$;

create function public.blocked_either_way(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.blocks
    where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a)
  );
$$;

-- 'friends', 'outgoing' (you asked them), 'incoming' (they asked you) or null.
create function public.friend_state(other uuid, uid uuid default auth.uid()) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when f.status = 'accepted' then 'friends'
    when f.requester_id = uid then 'outgoing'
    else 'incoming'
  end
  from public.friendships f
  where (f.requester_id = uid and f.addressee_id = other) or (f.requester_id = other and f.addressee_id = uid);
$$;

-- Returns the resulting state: 'outgoing', or 'friends' if they had already asked you.
create function public.send_friend_request(p_user_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_state text;
begin
  if p_user_id = auth.uid() then raise exception 'cannot_add'; end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then raise exception 'cannot_add'; end if;
  -- Same error as above: don't reveal blocks.
  if public.blocked_either_way(auth.uid(), p_user_id) then raise exception 'cannot_add'; end if;

  v_state := public.friend_state(p_user_id);
  if v_state = 'incoming' then
    update public.friendships set status = 'accepted', responded_at = now()
     where requester_id = p_user_id and addressee_id = auth.uid();
    return 'friends';
  elsif v_state is not null then
    return v_state;
  end if;

  if (select count(*) from public.friendships
       where requester_id = auth.uid() and created_at > now() - interval '1 day') >= 100 then
    raise exception 'too_many_requests';
  end if;
  insert into public.friendships (requester_id, addressee_id) values (auth.uid(), p_user_id);
  return 'outgoing';
end $$;

create function public.respond_to_friend_request(p_user_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_accept then
    update public.friendships set status = 'accepted', responded_at = now()
     where requester_id = p_user_id and addressee_id = auth.uid() and status = 'pending';
  else
    delete from public.friendships
     where requester_id = p_user_id and addressee_id = auth.uid() and status = 'pending';
  end if;
  if not found then raise exception 'no_pending_request'; end if;
end $$;

-- Unfriend, or cancel a request you sent.
create function public.remove_friend(p_user_id uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.friendships
   where (requester_id = auth.uid() and addressee_id = p_user_id)
      or (requester_id = p_user_id and addressee_id = auth.uid() and status = 'accepted');
$$;

-- Blocking someone also ends any friendship or request between you.
create or replace function public.block_user(p_user_id uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.blocks (blocker_id, blocked_id) values (auth.uid(), p_user_id) on conflict do nothing;
  delete from public.friendships
   where (requester_id = auth.uid() and addressee_id = p_user_id)
      or (requester_id = p_user_id and addressee_id = auth.uid());
$$;

-- Which of these phone hashes belong to PlusOne users. Sends back only matches, never the rest.
create function public.match_contacts(p_hashes text[])
returns table (hash text, id uuid, first_name text, last_initial text, avatar_color text,
               verification_status public.verification_status, friend_state text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if cardinality(p_hashes) > 2000 then raise exception 'too_many_contacts'; end if;
  return query
    select h.hash, p.id, p.first_name, p.last_initial, p.avatar_color, p.verification_status,
           public.friend_state(p.id)
    from public.phone_hashes h join public.profiles p on p.id = h.user_id
    where h.hash = any (p_hashes)
      and p.id <> auth.uid()
      and not public.blocked_either_way(auth.uid(), p.id);
end $$;

-- ───────────────────────── Private groups: friends see and join ─────────────────────────

create table public.group_invites (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  invited_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
alter table public.group_invites enable row level security;
-- You see invites sent to you, and the invites in groups you're in.
create policy "invites read" on public.group_invites for select to authenticated using (
  user_id = auth.uid() or public.member_status_in(group_id) = 'approved'
);

create function public.is_invited(gid uuid, uid uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.group_invites where group_id = gid and user_id = uid);
$$;

-- Every private group keeps an invite code (for people who aren't on PlusOne yet);
-- a public group may keep the one it had while private.
alter table public.groups drop constraint groups_check;
alter table public.groups add constraint groups_private_has_code check (visibility = 'public' or invite_code is not null);

drop policy "groups read" on public.groups;
create policy "groups read" on public.groups for select to authenticated using (
  (visibility = 'public' and cancelled_at is null)
  or host_id = auth.uid()
  or public.member_status_in(id) in ('approved', 'pending')
  or (cancelled_at is null and public.is_friend(host_id))
  or (cancelled_at is null and public.is_invited(id))
);

-- Same as 0001, plus: a private group lets in the host's friends and invited people without the code.
create or replace function public.join_group(p_group_id uuid, p_invite_code text default null)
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
  if g.visibility = 'private'
     and g.invite_code is distinct from p_invite_code
     and not public.is_friend(g.host_id)
     and not public.is_invited(p_group_id) then
    raise exception 'group_not_found';
  end if;
  if not exists (select 1 from public.showtimes where id = g.showtime_id and starts_at > now()) then
    raise exception 'showtime_started';
  end if;

  v_existing := public.member_status_in(p_group_id);
  if v_existing in ('approved', 'pending') then return v_existing; end if;
  if v_existing in ('declined', 'removed') then raise exception 'cannot_join'; end if;
  if public.blocked_in_group(p_group_id, auth.uid()) then raise exception 'cannot_join'; end if;
  if exists (
    select 1 from public.group_members m join public.groups g2 on g2.id = m.group_id
    where m.user_id = auth.uid() and m.status in ('approved', 'pending')
      and g2.showtime_id = g.showtime_id and g2.cancelled_at is null
  ) then raise exception 'already_in_group_for_showtime'; end if;

  select count(*) into v_count from public.group_members where group_id = p_group_id and status = 'approved';
  if v_count >= g.capacity then raise exception 'group_full'; end if;

  -- Someone a member invited by name is expected: no approval step.
  v_status := case when g.join_mode = 'open' or public.is_invited(p_group_id) then 'approved' else 'pending' end;
  insert into public.group_members (group_id, user_id, status) values (p_group_id, auth.uid(), v_status)
  on conflict (group_id, user_id) do update set status = excluded.status, seat = null, joined_at = now();

  if v_status = 'approved' then
    insert into public.messages (group_id, user_id, kind, body)
    select p_group_id, auth.uid(), 'system', p.first_name || ' joined the group'
    from public.profiles p where p.id = auth.uid();
  end if;
  return v_status;
end $$;

-- Members invite their own friends. Returns how many new invites were sent.
create function public.invite_to_group(p_group_id uuid, p_user_ids uuid[]) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_count int;
begin
  if public.member_status_in(p_group_id) is distinct from 'approved' then raise exception 'not_member'; end if;
  if cardinality(p_user_ids) > 20 then raise exception 'too_many_invites'; end if;
  insert into public.group_invites (group_id, user_id, invited_by)
  select p_group_id, u, auth.uid()
  from unnest(p_user_ids) as u
  where public.is_friend(u)
    and public.member_status_in(p_group_id, u) is distinct from 'approved'
    and not public.blocked_in_group(p_group_id, u)
  on conflict do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

create function public.set_group_visibility(p_group_id uuid, p_visibility public.group_visibility) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.groups
     set visibility = p_visibility,
         invite_code = coalesce(invite_code, encode(extensions.gen_random_bytes(6), 'hex'))
   where id = p_group_id and host_id = auth.uid() and cancelled_at is null;
  if not found then raise exception 'not_host'; end if;
end $$;

-- create_group now gives every group an invite code, so switching to private later just works.
create or replace function public.create_group(
  p_showtime_id uuid,
  p_capacity int,
  p_join_mode public.join_mode,
  p_visibility public.group_visibility,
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

  insert into public.groups (showtime_id, host_id, visibility, join_mode, capacity, note, invite_code)
  values (p_showtime_id, auth.uid(), p_visibility, p_join_mode, p_capacity, nullif(trim(p_note), ''),
          encode(extensions.gen_random_bytes(6), 'hex'))
  returning id into v_id;

  insert into public.group_members (group_id, user_id, status) values (v_id, auth.uid(), 'approved');
  if nullif(trim(p_note), '') is not null then
    insert into public.messages (group_id, user_id, body) values (v_id, auth.uid(), trim(p_note));
  end if;
  return v_id;
end $$;

-- The invite code is the key to a private group: only approved members may read it.
revoke select on public.groups from authenticated;
grant select (id, showtime_id, host_id, visibility, join_mode, capacity, note, cancelled_at, created_at)
  on public.groups to authenticated;
create function public.group_invite_code(p_group_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select invite_code from public.groups
  where id = p_group_id and public.member_status_in(p_group_id) = 'approved';
$$;

revoke execute on all functions in schema public from anon, public;
grant execute on function
  public.create_group, public.join_group, public.respond_to_request, public.leave_group,
  public.block_user, public.preview_invite, public.is_verified,
  public.send_friend_request, public.respond_to_friend_request, public.remove_friend,
  public.match_contacts, public.invite_to_group, public.set_group_visibility, public.group_invite_code,
  public.member_status_in, public.is_host, public.blocked_in_group,
  public.is_friend, public.is_invited, public.friend_state, public.blocked_either_way
to authenticated;

alter publication supabase_realtime add table public.friendships, public.group_invites;
