-- The film list follows the synced showtimes: films playing at our AMCs are listed, most showtimes
-- first; films with no upcoming showtimes drop off (unless a group is still going to one). Called by
-- sync-showtimes after a run with no errors, so a failed search never empties the list.
create function public.refresh_movie_list() returns int
language sql security definer set search_path = '' as $$
  with counts as (
    select m.id, count(s.id) as n
      from public.movies m
      left join public.showtimes s on s.movie_id = m.id and s.source = 'provider' and s.starts_at > now()
     group by m.id
  ), ranked as (
    select id, row_number() over (order by n desc, id) as r from counts where n > 0
  ), changed as (
    update public.movies m
       set rank = r.r,
           in_theaters = r.id is not null or exists (
             select 1 from public.groups g join public.showtimes s on s.id = g.showtime_id
              where s.movie_id = m.id and s.starts_at > now() and g.cancelled_at is null)
      from counts c left join ranked r on r.id = c.id
     where m.id = c.id
    returning m.in_theaters
  )
  select count(*)::int from changed where in_theaters;
$$;
revoke execute on function public.refresh_movie_list from anon, authenticated, public;
grant execute on function public.refresh_movie_list to service_role;
