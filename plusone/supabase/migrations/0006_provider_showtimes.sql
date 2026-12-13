-- Real showtimes. The sync-showtimes Edge Function fills `showtimes` (source 'provider') from Google's
-- showtimes box via SerpApi, every other day; hosts tap one of those times when they start a group,
-- or still type a time themselves (source 'host') when a film or theater isn't covered.

-- One row per theater per sync, for debugging and so repeat calls don't use up SerpApi searches.
create table public.showtime_syncs (
  id bigint generated always as identity primary key,
  theater_id uuid not null references public.theaters (id) on delete cascade,
  ran_at timestamptz not null default now(),
  ok boolean not null,
  showtimes int not null default 0,
  error text
);
create index showtime_syncs_recent on public.showtime_syncs (theater_id, ran_at desc);
-- Only the Edge Function (service role) reads or writes it.
alter table public.showtime_syncs enable row level security;

-- Upcoming showtimes for a film, for the time buttons.
create index showtimes_movie_upcoming on public.showtimes (movie_id, starts_at) where source = 'provider';

-- Removes provider times that are no longer listed between p_from and p_to at a theater
-- (AMC changed its schedule), keeping any that already have a group.
create function public.prune_provider_showtimes(p_theater_id uuid, p_keep uuid[], p_from timestamptz, p_to timestamptz)
returns int language sql security definer set search_path = '' as $$
  with gone as (
    delete from public.showtimes s
     where s.theater_id = p_theater_id and s.source = 'provider'
       and s.starts_at between p_from and p_to
       and s.id <> all (p_keep)
       and not exists (select 1 from public.groups g where g.showtime_id = s.id)
    returning 1
  )
  select count(*)::int from gone;
$$;
revoke execute on function public.prune_provider_showtimes from anon, authenticated, public;
grant execute on function public.prune_provider_showtimes to service_role;
