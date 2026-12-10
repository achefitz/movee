-- Phone-number accounts, Partiful style: no password and no ID check.
-- An account is a confirmed phone number (Supabase phone OTP) plus a first name.
-- That is what joining, starting and chatting in groups now require.

-- Kept under its old name because every RPC and policy calls it; it now means
-- "has a PlusOne account", not "passed an ID check".
create or replace function public.is_verified(uid uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p join auth.users u on u.id = p.id
    where p.id = uid and p.first_name <> '' and u.phone_confirmed_at is not null
  );
$$;

-- The last step of sign-up: your name. Only the last initial is kept.
create function public.set_my_name(p_first text, p_last text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_first text := btrim(regexp_replace(coalesce(p_first, ''), '\s+', ' ', 'g'));
  v_last text := upper(left(btrim(coalesce(p_last, '')), 1));
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if char_length(v_first) not between 1 and 40 then raise exception 'invalid_name'; end if;
  update public.profiles set first_name = v_first, last_initial = nullif(v_last, '') where id = auth.uid();
end $$;
revoke execute on function public.set_my_name from anon, public;
grant execute on function public.set_my_name to authenticated;

-- Same as 0002 without the verification status.
drop function public.match_contacts(text[]);
create function public.match_contacts(p_hashes text[])
returns table (hash text, id uuid, first_name text, last_initial text, avatar_color text, friend_state text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if cardinality(p_hashes) > 2000 then raise exception 'too_many_contacts'; end if;
  return query
    select h.hash, p.id, p.first_name, p.last_initial, p.avatar_color, public.friend_state(p.id)
    from public.phone_hashes h join public.profiles p on p.id = h.user_id
    where h.hash = any (p_hashes)
      and p.id <> auth.uid()
      and not public.blocked_either_way(auth.uid(), p.id);
end $$;
revoke execute on function public.match_contacts from anon, public;
grant execute on function public.match_contacts to authenticated;

-- ID verification is gone: its table, its status and the webhook that wrote them.
drop table public.verifications;
alter table public.profiles drop column verification_status, drop column verified_at;
drop type public.verification_status;
