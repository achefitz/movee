-- Every US AMC theater (supabase/theaters.sql), found by ZIP code (supabase/zips.sql), and usernames.

-- ───────────────────────── Theaters nationwide ─────────────────────────
alter table public.theaters
  add column city text,
  add column state text,
  add column zip text,
  -- Showtimes are shown in the theater's own time zone.
  add column tz text not null default 'America/New_York',
  -- Synced every other day no matter what (the Manhattan ones); others once someone picks them.
  add column always_sync boolean not null default false,
  add column picked_at timestamptz;

create table public.zip_codes (
  zip text primary key check (zip ~ '^\d{5}$'),
  lat double precision not null,
  lng double precision not null
);
alter table public.zip_codes enable row level security;
create policy "zip read" on public.zip_codes for select to anon, authenticated using (true);

-- Great-circle distance in miles.
create function public.miles(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision language sql immutable set search_path = '' as $$
  select 3958.8 * 2 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)));
$$;

-- The theaters nearest a ZIP code, closest first. Empty for an unknown ZIP.
create function public.nearest_theaters(p_zip text, p_limit int default 10)
returns table (theater_id uuid, miles double precision)
language sql stable security definer set search_path = '' as $$
  select t.id, public.miles(z.lat, z.lng, t.lat, t.lng) as miles
    from public.zip_codes z, public.theaters t
   where z.zip = left(btrim(p_zip), 5) and t.lat is not null
   order by 2
   limit least(greatest(coalesce(p_limit, 10), 1), 25);
$$;
grant execute on function public.nearest_theaters to anon, authenticated;

-- Someone picked this theater: the sync job fetches its showtimes within the hour (budget allowing).
alter table public.theaters add column sync_requested_at timestamptz;

-- Called when someone chooses a theater. Marks it as wanted (the sync job covers theaters picked in
-- the last 7 days) and, if it has no recent showtimes, asks the sync job to fetch it now. Returns
-- true when a fetch was started, so the app can say times are on the way. The job keeps to its
-- monthly SerpApi budget whoever calls it. Needs pg_net and two Vault secrets, sync_showtimes_url
-- and sync_showtimes_secret; without them (local tests) it only marks the pick.
create function public.note_theater_pick(p_theater_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_provider text;
  v_url text;
  v_secret text;
begin
  update public.theaters set picked_at = now()
   where id = p_theater_id and (picked_at is null or picked_at < now() - interval '1 hour');

  update public.theaters t set sync_requested_at = now()
   where t.id = p_theater_id
     and (t.sync_requested_at is null or t.sync_requested_at < now() - interval '15 minutes')
     and not exists (select 1 from public.showtime_syncs s
                      where s.theater_id = t.id and s.ok and s.ran_at > now() - interval '36 hours')
  returning t.provider_id into v_provider;
  if v_provider is null then return false; end if;

  begin
    select max(decrypted_secret) filter (where name = 'sync_showtimes_url'),
           max(decrypted_secret) filter (where name = 'sync_showtimes_secret')
      into v_url, v_secret
      from vault.decrypted_secrets where name in ('sync_showtimes_url', 'sync_showtimes_secret');
  exception when others then
    return false;
  end;
  if v_url is null or v_secret is null then return false; end if;

  perform net.http_post(url := v_url, body := jsonb_build_object('theater', v_provider),
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret, 'Content-Type', 'application/json'),
    timeout_milliseconds := 120000);
  return true;
end $$;
grant execute on function public.note_theater_pick to anon, authenticated;

-- ───────────────────────── Usernames ─────────────────────────
-- Lower case letters, digits, "_" and "."; 3–20 characters; unique. Friends can add you by it.
alter table public.profiles add column username text unique check (username ~ '^[a-z0-9_.]{3,20}$');

-- An account is now: signed in, with a first name and a username.
create or replace function public.is_verified(uid uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = uid and p.first_name <> '' and p.username is not null);
$$;

create function public.normalize_username(p text) returns text
language sql immutable set search_path = '' as $$
  select lower(btrim(regexp_replace(coalesce(p, ''), '^@', '')));
$$;

-- For the sign-up form, before the code is sent. Works signed out.
create function public.username_available(p_username text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.normalize_username(p_username) ~ '^[a-z0-9_.]{3,20}$'
     and not exists (select 1 from public.profiles where username = public.normalize_username(p_username)
                                                     and id is distinct from auth.uid());
$$;
grant execute on function public.username_available to anon, authenticated;

-- The last step of sign-up (right after the emailed code): name and username together.
create function public.set_my_profile(p_first text, p_last text, p_username text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_first text := btrim(regexp_replace(coalesce(p_first, ''), '\s+', ' ', 'g'));
  v_last text := upper(left(btrim(coalesce(p_last, '')), 1));
  v_user text := public.normalize_username(p_username);
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if char_length(v_first) not between 1 and 40 then raise exception 'invalid_name'; end if;
  if v_user !~ '^[a-z0-9_.]{3,20}$' then raise exception 'invalid_username'; end if;
  begin
    update public.profiles set first_name = v_first, last_initial = nullif(v_last, ''), username = v_user where id = auth.uid();
  exception when unique_violation then
    raise exception 'username_taken';
  end;
end $$;
revoke execute on function public.set_my_profile from anon, public;
grant execute on function public.set_my_profile to authenticated;

-- Look someone up by username to add them. Nothing for people who blocked you (or you them).
create function public.find_user(p_username text)
returns table (id uuid, first_name text, last_initial text, avatar_color text, username text, friend_state text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.first_name, p.last_initial, p.avatar_color, p.username,
         case when p.id = auth.uid() then 'self' else public.friend_state(p.id) end
    from public.profiles p
   where p.username = public.normalize_username(p_username)
     and p.first_name <> ''
     and not public.blocked_either_way(auth.uid(), p.id);
$$;
revoke execute on function public.find_user from anon, public;
grant execute on function public.find_user to authenticated;

-- ───────────────────────── Sign-up in one step ─────────────────────────
-- The sign-up form sends first name, last name and username with the email (auth user metadata).
-- When the email is confirmed (code or link) they become the profile, so confirming lands you in
-- the app. Not before: an unconfirmed email can't hold a username. If the username was taken in
-- the meantime, or anything is invalid, the profile stays blank and the app asks again.
create function public.apply_signup_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_first text := btrim(regexp_replace(coalesce(m ->> 'first_name', ''), '\s+', ' ', 'g'));
  v_last text := upper(left(btrim(coalesce(m ->> 'last_name', '')), 1));
  v_user text := public.normalize_username(m ->> 'username');
begin
  if new.email_confirmed_at is null
     or char_length(v_first) not between 1 and 40
     or v_user !~ '^[a-z0-9_.]{3,20}$' then
    return new;
  end if;
  begin
    update public.profiles set first_name = v_first, last_initial = nullif(v_last, ''), username = v_user
     where id = new.id and username is null;
  exception when unique_violation then
    null; -- taken since the form checked; the app asks for another
  end;
  return new;
end $$;
revoke execute on function public.apply_signup_profile from anon, authenticated, public;
-- After on_auth_user_created (trigger names fire in alphabetical order), so the profile row exists.
create trigger on_auth_user_signup_profile after insert or update of email_confirmed_at on auth.users
  for each row execute function public.apply_signup_profile();
