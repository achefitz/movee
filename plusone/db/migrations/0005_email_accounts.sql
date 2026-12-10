-- Email + password accounts. Supabase's email sign-in is free; with "Confirm email" turned
-- off in Auth settings no email is ever sent, so there's no SMS or mail provider to pay for.
-- An account is now a signed-in user with a first name.
--
-- Phone numbers are gone, and contact matching with them: an unconfirmed number could be
-- claimed by anyone. Friends add each other with a personal link instead.

-- Kept under its old name because every RPC and policy calls it: "has a PlusOne account".
create or replace function public.is_verified(uid uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = uid and p.first_name <> '');
$$;

drop function public.match_contacts(text[]);
drop trigger on_auth_user_phone on auth.users;
drop function public.sync_phone_hash();
drop table public.phone_hashes;
drop function public.phone_hash(text);

-- ───────────────────────── Friend links ─────────────────────────
-- One per person, e.g. https://…/add/k3J9xQ2pLm7w. Opening someone's link and tapping Add
-- makes you friends straight away: sharing it is the owner's yes. Resetting it retires the
-- old one. No policies: only the functions below read or write it.
create table public.friend_links (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  code text not null unique,
  created_at timestamptz not null default now()
);
alter table public.friend_links enable row level security;
revoke all on public.friend_links from anon, authenticated;

create function public.new_friend_code() returns text
language sql volatile set search_path = '' as $$
  select translate(encode(extensions.gen_random_bytes(9), 'base64'), '+/', '-_');
$$;

-- Your link's code, made the first time you ask.
create function public.my_friend_code() returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_code text;
begin
  if not public.is_verified() then raise exception 'verification_required'; end if;
  insert into public.friend_links (user_id, code) values (auth.uid(), public.new_friend_code())
    on conflict (user_id) do nothing;
  select code into v_code from public.friend_links where user_id = auth.uid();
  return v_code;
end $$;

-- New code; the old link stops working. Friends you already have stay friends.
create function public.reset_friend_code() returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_code text := public.new_friend_code();
begin
  if not public.is_verified() then raise exception 'verification_required'; end if;
  insert into public.friend_links (user_id, code) values (auth.uid(), v_code)
    on conflict (user_id) do update set code = excluded.code, created_at = now();
  return v_code;
end $$;

-- Whose link this is, so the page can say "Add Maya R.?". Works signed out (first name and
-- last initial only). Nothing for unknown codes or people who blocked you.
create function public.preview_friend_link(p_code text)
returns table (id uuid, first_name text, last_initial text, avatar_color text, friend_state text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.first_name, p.last_initial, p.avatar_color,
         case when p.id = auth.uid() then 'self' else public.friend_state(p.id) end
  from public.friend_links l join public.profiles p on p.id = l.user_id
  where l.code = p_code and p.first_name <> ''
    and (auth.uid() is null or not public.blocked_either_way(auth.uid(), p.id));
$$;

-- Returns 'friends'. Accepts a pending request either way.
create function public.add_friend_by_link(p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid;
begin
  if not public.is_verified() then raise exception 'verification_required'; end if;
  select user_id into v_owner from public.friend_links where code = p_code;
  if v_owner is null or v_owner = auth.uid() or public.blocked_either_way(auth.uid(), v_owner) then
    raise exception 'cannot_add';
  end if;
  if public.friend_state(v_owner) = 'friends' then return 'friends'; end if;
  if (select count(*) from public.friendships
       where requester_id = auth.uid() and created_at > now() - interval '1 day') >= 100 then
    raise exception 'too_many_requests';
  end if;
  update public.friendships set status = 'accepted', responded_at = now()
   where (requester_id = auth.uid() and addressee_id = v_owner) or (requester_id = v_owner and addressee_id = auth.uid());
  if not found then
    insert into public.friendships (requester_id, addressee_id, status, responded_at)
      values (auth.uid(), v_owner, 'accepted', now());
  end if;
  return 'friends';
end $$;

revoke execute on function public.new_friend_code, public.my_friend_code, public.reset_friend_code,
  public.preview_friend_link, public.add_friend_by_link from anon, public;
grant execute on function public.my_friend_code, public.reset_friend_code, public.add_friend_by_link,
  public.preview_friend_link to authenticated;
grant execute on function public.preview_friend_link to anon;
