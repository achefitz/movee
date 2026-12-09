-- Local/dev seed. In production the sync-showtimes function fills movies and showtimes.
-- Theatres are real AMC NYC locations; films are placeholders until the provider is wired up.

insert into public.theaters (provider_id, name, neighborhood, address, ticket_url) values
  ('amc-lincoln-square-13', 'AMC Lincoln Square 13', 'Upper West Side', '1998 Broadway, New York, NY 10023',
   'https://www.amctheatres.com/movie-theatres/new-york-city/amc-lincoln-square-13'),
  ('amc-empire-25', 'AMC Empire 25', 'Times Square', '234 W 42nd St, New York, NY 10036',
   'https://www.amctheatres.com/movie-theatres/new-york-city/amc-empire-25'),
  ('amc-34th-street-14', 'AMC 34th Street 14', 'Herald Square', '312 W 34th St, New York, NY 10001',
   'https://www.amctheatres.com/movie-theatres/new-york-city/amc-34th-street-14'),
  ('amc-kips-bay-15', 'AMC Kips Bay 15', 'Kips Bay', '570 2nd Ave, New York, NY 10016',
   'https://www.amctheatres.com/movie-theatres/new-york-city/amc-kips-bay-15')
on conflict (provider_id) do nothing;

insert into public.movies (provider_id, title, genre, mpaa_rating, runtime_min, color_a, color_b) values
  ('sample-harbor-lights', 'Harbor Lights', 'Drama', 'R', 124, '#1f3b73', '#f08a5d'),
  ('sample-orbit-nine', 'Orbit Nine', 'Sci-fi', 'PG-13', 141, '#0d0d2b', '#5b6cff'),
  ('sample-quiet-field', 'The Quiet Field', 'Indie', 'R', 98, '#2f4a2b', '#d8c36a'),
  ('sample-night-shift', 'Night Shift', 'Thriller', 'R', 112, '#3a0f1e', '#ff4f6d'),
  ('sample-paper-moons', 'Paper Moons', 'Animation', 'PG', 95, '#2b1a4a', '#ffb3c7'),
  ('sample-lulus', 'Last Call at Lulu’s', 'Comedy', 'R', 104, '#43260e', '#ffcf5c')
on conflict (provider_id) do nothing;

-- 4:30pm, 7:15pm, 9:45pm New York time for the next 5 days, every film at every theatre.
insert into public.showtimes (provider_id, movie_id, theater_id, starts_at, format, purchase_url)
select
  'seed-' || m.provider_id || '-' || t.provider_id || '-' || to_char(d, 'YYYYMMDD') || '-' || replace(tm, ':', ''),
  m.id, t.id,
  ((d::date + tm::time) at time zone 'America/New_York'),
  case when m.provider_id = 'sample-orbit-nine' and t.provider_id = 'amc-empire-25' then 'IMAX' else 'Standard' end,
  t.ticket_url
from public.movies m
cross join public.theaters t
cross join generate_series(
  (now() at time zone 'America/New_York')::date,
  (now() at time zone 'America/New_York')::date + 4,
  interval '1 day') d
cross join unnest(array['16:30', '19:15', '21:45']) tm
on conflict (provider_id) do nothing;
