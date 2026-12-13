-- AMC NYC theaters. Films come from supabase/movies.sql (node scripts/movies-sql.mjs, from TMDB);
-- showtimes are entered by hosts when they start a group (0004_host_showtimes.sql).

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
