-- Sample films and generated showtimes, for the tests only.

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
