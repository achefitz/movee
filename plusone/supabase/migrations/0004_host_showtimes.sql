-- Host-entered showtimes. Until a showtime feed is connected (AMC's API is pending), the person
-- starting a group picks the film, the AMC theater and the time they're going, which they
-- check on AMC anyway when they buy their ticket. Two hosts who pick the same film, theater
-- and time share one showtime, so "one group per showtime" still holds.

alter table public.showtimes
  alter column provider_id drop not null,
  add column source text not null default 'provider' check (source in ('provider', 'host')),
  add column created_by uuid references public.profiles (id) on delete set null;
create unique index showtimes_slot on public.showtimes (movie_id, theater_id, starts_at);

-- Which films to offer: the TMDB "now playing" list (scripts/movies-sql.mjs keeps it current).
alter table public.movies add column in_theaters boolean not null default true, add column rank int;

create function public.create_group_at(
  p_movie_id uuid,
  p_theater_id uuid,
  p_starts_at timestamptz,
  p_capacity int,
  p_join_mode public.join_mode,
  p_visibility public.group_visibility,
  p_note text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_showtime uuid;
  v_ticket text;
begin
  if not public.is_verified() then raise exception 'verification_required'; end if;
  if not exists (select 1 from public.movies where id = p_movie_id and in_theaters) then
    raise exception 'movie_unavailable';
  end if;
  select ticket_url into v_ticket from public.theaters where id = p_theater_id;
  if not found then raise exception 'theater_unavailable'; end if;
  if p_starts_at < now() + interval '5 minutes' or p_starts_at > now() + interval '14 days' then
    raise exception 'invalid_time';
  end if;

  -- Showtimes start on the minute.
  insert into public.showtimes (movie_id, theater_id, starts_at, purchase_url, source, created_by)
  values (p_movie_id, p_theater_id, date_trunc('minute', p_starts_at), v_ticket, 'host', auth.uid())
  on conflict (movie_id, theater_id, starts_at) do nothing;
  select id into v_showtime from public.showtimes
   where movie_id = p_movie_id and theater_id = p_theater_id and starts_at = date_trunc('minute', p_starts_at);

  return public.create_group(v_showtime, p_capacity, p_join_mode, p_visibility, p_note);
end $$;

revoke execute on function public.create_group_at from anon, public;
grant execute on function public.create_group_at to authenticated;
