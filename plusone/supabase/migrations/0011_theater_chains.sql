-- Regal, Cinemark and Alamo Drafthouse theaters alongside AMC (supabase/theaters.sql), and picking
-- which chains you see. Showtimes for any chain come from the same Google search (sync-showtimes).

alter table public.theaters
  add column chain text not null default 'amc' check (chain in ('amc', 'regal', 'cinemark', 'alamo'));
create index theaters_chain on public.theaters (chain);

-- Same as before, plus p_chains: only those chains (null or empty = every chain).
drop function public.nearest_theaters(text, int);
create function public.nearest_theaters(p_zip text, p_limit int default 10, p_chains text[] default null)
returns table (theater_id uuid, miles double precision)
language sql stable security definer set search_path = '' as $$
  select t.id, public.miles(z.lat, z.lng, t.lat, t.lng) as miles
    from public.zip_codes z, public.theaters t
   where z.zip = left(btrim(p_zip), 5) and t.lat is not null
     and (coalesce(cardinality(p_chains), 0) = 0 or t.chain = any (p_chains))
   order by 2
   limit least(greatest(coalesce(p_limit, 10), 1), 25);
$$;
grant execute on function public.nearest_theaters to anon, authenticated;
