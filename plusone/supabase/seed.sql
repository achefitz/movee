-- AMC NYC theaters (Manhattan). Films come from supabase/movies.sql (node scripts/movies-sql.mjs, from
-- TMDB) and from the sync-showtimes function, which also loads each theater's real showtimes. Hosts
-- can still type a time when one isn't listed (0004_host_showtimes.sql). Safe to run again.

insert into public.theaters (provider_id, name, neighborhood, address, ticket_url) values
  ('amc-lincoln-square-13', 'AMC Lincoln Square 13', 'Upper West Side', '1998 Broadway, New York, NY 10023',
   'https://www.amctheatres.com/movie-theatres/new-york-city/amc-lincoln-square-13'),
  ('amc-empire-25', 'AMC Empire 25', 'Times Square', '234 W 42nd St, New York, NY 10036',
   'https://www.amctheatres.com/movie-theatres/new-york-city/amc-empire-25'),
  ('amc-34th-street-14', 'AMC 34th Street 14', 'Herald Square', '312 W 34th St, New York, NY 10001',
   'https://www.amctheatres.com/movie-theatres/new-york-city/amc-34th-street-14'),
  ('amc-kips-bay-15', 'AMC Kips Bay 15', 'Kips Bay', '570 2nd Ave, New York, NY 10016',
   'https://www.amctheatres.com/movie-theatres/new-york-city/amc-kips-bay-15'),
  ('amc-84th-street-6', 'AMC 84th Street 6', 'Upper West Side', '2310 Broadway, New York, NY 10024',
   'https://www.amctheatres.com/movie-theatres/new-york-city/amc-84th-street-6'),
  ('amc-19th-st-east-6', 'AMC 19th St. East 6', 'Flatiron', '890 Broadway, New York, NY 10003',
   'https://www.amctheatres.com/movie-theatres/new-york-city/amc-19th-st-east-6'),
  ('amc-village-7', 'AMC Village 7', 'East Village', '66 3rd Ave, New York, NY 10003',
   'https://www.amctheatres.com/movie-theatres/new-york-city/amc-village-7'),
  ('amc-magic-johnson-harlem-9', 'AMC Magic Johnson Harlem 9', 'Harlem', '2309 Frederick Douglass Blvd, New York, NY 10027',
   'https://www.amctheatres.com/movie-theatres/new-york-city/amc-magic-johnson-harlem-9')
on conflict (provider_id) do nothing;
