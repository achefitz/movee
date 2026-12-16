\set QUIET 1
\pset tuples_only on
-- A sealed chat message (end-to-end encrypted; the server only checks its shape).
\set env '{"v":1,"n":"bm9uY2U=","c":"Y2lwaGVy","d":"11111111-0000-0000-0000-000000000000","k":{}}'
create function public.t(label text, q text) returns text language plpgsql as $f$
declare r text; begin execute q into r; return label || ': ok ' || coalesce(r, ''); exception when others then return label || ': ERR ' || sqlerrm; end $f$;
grant execute on function public.t to anon, authenticated;
insert into auth.users values ('aaaaaaaa-0000-0000-0000-000000000000'),('bbbbbbbb-0000-0000-0000-000000000000'),('cccccccc-0000-0000-0000-000000000000'),('dddddddd-0000-0000-0000-000000000000');
-- An account = signed in with a first name and a username. C has neither yet.
update profiles set first_name = upper(left(id::text,1)), username = 'user_' || left(id::text,1) where id::text not like 'c%';
select id as s1 from showtimes where starts_at > now() + interval '1 day' order by provider_id limit 1 \gset
select id as s2 from showtimes where starts_at > now() + interval '1 day' order by provider_id offset 1 limit 1 \gset
set role authenticated;
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000000';
select t('C without an account creates group (expect verification_required)', format($$select create_group(%L,2,'open','public','hi')::text$$, :'s1'));
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000000';
select create_group(:'s1', 2, 'open', 'public', 'Meet at concessions') as g1 \gset
select create_group(:'s2', 4, 'approval', 'private', '') as g2 \gset
select t('A creates 2nd group same showtime (expect already_in_group)', format($$select create_group(%L,2,'open','public','')::text$$, :'s1'));
select t('A updates own name directly (expect denied)', $$update profiles set first_name='Zed' where id=auth.uid() returning 1$$);
select t('A direct insert into group_members (expect denied)', format($$insert into group_members values (%L, auth.uid(), 'approved') returning 1$$, :'g2'));
select t('A reads invite_code column (expect permission denied)', format($$select invite_code from groups where id=%L$$, :'g2'));
select group_invite_code(:'g2') as code \gset
set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000000';
select t('B joins open g1 (expect approved)', format($$select join_group(%L)::text$$, :'g1'));
select t('B sees private g2 (expect 0)', format($$select count(*)::text from groups where id=%L$$, :'g2'));
select t('B joins g2 without code (expect group_not_found)', format($$select join_group(%L)::text$$, :'g2'));
select t('B joins g2 with code (expect pending)', format($$select join_group(%L,%L)::text$$, :'g2', :'code'));
select t('B sees g2 now (expect 1)', format($$select count(*)::text from groups where id=%L$$, :'g2'));
select t('B reads g2 chat while pending (expect 0)', format($$select count(*)::text from messages where group_id=%L$$, :'g2'));
select t('B sends plain text in g1 (expect check violation)', format($$insert into messages (group_id,user_id,body) values (%L, auth.uid(), 'hey') returning 1$$, :'g1'));
select t('B sends sealed in g1', format($$insert into messages (group_id,user_id,sealed) values (%L, auth.uid(), %L) returning 1$$, :'g1', :'env'));
select t('B sends a bad envelope (expect check violation)', format($$insert into messages (group_id,user_id,sealed) values (%L, auth.uid(), '{"c":"x"}') returning 1$$, :'g1'));
select t('B posts seat G9', format($$update group_members set seat='G9' where group_id=%L and user_id=auth.uid() returning seat$$, :'g1'));
select t('B bad seat (expect check violation)', format($$update group_members set seat='nope' where group_id=%L and user_id=auth.uid() returning seat$$, :'g1'));
select t('B changes own status (expect denied)', format($$update group_members set status='approved' where group_id=%L and user_id=auth.uid() returning 1$$, :'g2'));
set request.jwt.claim.sub = 'dddddddd-0000-0000-0000-000000000000';
select t('D joins full g1 (expect group_full)', format($$select join_group(%L)::text$$, :'g1'));
select t('D reads g1 chat as non-member (expect 0)', format($$select count(*)::text from messages where group_id=%L$$, :'g1'));
select t('D sees g1 members (expect 2)', format($$select count(*)::text from group_members where group_id=%L$$, :'g1'));
select t('D sends to g1 (expect RLS violation)', format($$insert into messages (group_id,user_id,sealed) values (%L, auth.uid(), %L) returning 1$$, :'g1', :'env'));
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000000';
select t('A sees pending B in g2 (expect 1)', format($$select count(*)::text from group_members where group_id=%L and status='pending'$$, :'g2'));
select t('A approves B', format($$select respond_to_request(%L,'bbbbbbbb-0000-0000-0000-000000000000',true)::text$$, :'g2'));
select t('A reads g1 chat (expect 2: join, sealed message; the note stays on the group)', format($$select count(*)::text from messages where group_id=%L$$, :'g1'));
select block_user('bbbbbbbb-0000-0000-0000-000000000000');
select t('A reads g1 chat after blocking B (expect 0)', format($$select count(*)::text from messages where group_id=%L$$, :'g1'));
select t('A reports B', $$insert into reports (reported_user_id, reason) values ('bbbbbbbb-0000-0000-0000-000000000000','harassment') returning 1$$);
select t('A reads reports (expect 0, moderators only)', $$select count(*)::text from reports$$);
select t('A leaves g1 as host', format($$select leave_group(%L)::text$$, :'g1'));
reset role;
select 'g1 host now B: ' || (host_id::text like 'b%') from groups where id = :'g1';
set role authenticated;
set request.jwt.claim.sub = 'dddddddd-0000-0000-0000-000000000000';
select block_user('aaaaaaaa-0000-0000-0000-000000000000');
select t('D joins g1 where nobody blocked (expect approved)', format($$select join_group(%L)::text$$, :'g1'));
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000000';
select t('C is_verified before a name (expect false)', $$select is_verified()::text$$);
select t('C sets only a name (expect ok)', $$select set_my_name('Cee', 'Dee')::text$$);
select t('C with a name but no username is not an account yet (expect false)', $$select is_verified()::text$$);
select t('C sets name + username (expect ok)', $$select set_my_profile('Cee', 'Dee', 'cee')::text$$);
select t('C is an account now (expect true)', $$select is_verified()::text$$);
select t('C name stored as first name + last initial (expect Cee D)', $$select first_name || ' ' || last_initial from profiles where id = auth.uid()$$);
select t('C blank name (expect invalid_name)', $$select set_my_name('   ', 'x')::text$$);
select t('C preview invite', format($$select (member_count||'/'||capacity) from preview_invite(%L)$$, :'code'));
set request.jwt.claim.sub = 'dddddddd-0000-0000-0000-000000000000';
select t('D (blocked A) joins g2 with code (expect cannot_join)', format($$select join_group(%L,%L)::text$$, :'g2', :'code'));
set role anon;
select t('anon reads movies (expect 18: 6 sample + 12 TMDB)', $$select count(*)::text from movies$$);
select t('anon reads groups (expect denied or 0)', $$select count(*)::text from groups$$);

-- ───────── Friends, friends-first private groups (0002) ─────────
reset role;
insert into auth.users (id) values
  ('eeeeeeee-0000-0000-0000-000000000000'), ('ffffffff-0000-0000-0000-000000000000'),
  ('99999999-0000-0000-0000-000000000000'), ('88888888-0000-0000-0000-000000000000');
-- H signed up but never gave a name.
update profiles set first_name = upper(left(id::text,1)), username = 'user_' || left(id::text,1) where id::text ~ '^(e|f|9)';
select id as s3 from showtimes where starts_at > now() + interval '1 day' order by provider_id offset 2 limit 1 \gset
select id as s4 from showtimes where starts_at > now() + interval '1 day' order by provider_id offset 3 limit 1 \gset
set role authenticated;
set request.jwt.claim.sub = 'eeeeeeee-0000-0000-0000-000000000000';
select t('E adds F (expect outgoing)', $$select send_friend_request('ffffffff-0000-0000-0000-000000000000')$$);
select t('E adds F again (expect outgoing)', $$select send_friend_request('ffffffff-0000-0000-0000-000000000000')$$);
select t('E adds self (expect cannot_add)', $$select send_friend_request(auth.uid())$$);
select t('E inserts friendship directly (expect RLS violation)', $$insert into friendships values (auth.uid(), '99999999-0000-0000-0000-000000000000', 'accepted') returning 1$$);
select create_group(:'s3', 4, 'open', 'private', '') as ge \gset
select create_group(:'s4', 4, 'approval', 'private', '') as ge2 \gset
set request.jwt.claim.sub = 'ffffffff-0000-0000-0000-000000000000';
select t('F sees E private group before accepting (expect 0)', format($$select count(*)::text from groups where id=%L$$, :'ge'));
select t('F accepts by adding E back (expect friends)', $$select send_friend_request('eeeeeeee-0000-0000-0000-000000000000')$$);
select t('F sees E private group as a friend (expect 1)', format($$select count(*)::text from groups where id=%L$$, :'ge'));
select t('F gets invite code as non-member (expect null)', format($$select coalesce(group_invite_code(%L), 'null')$$, :'ge'));
select t('F joins without code as friend (expect approved)', format($$select join_group(%L)::text$$, :'ge'));
select t('F gets invite code as member (expect true)', format($$select (group_invite_code(%L) is not null)::text$$, :'ge'));
select t('F invites to ge2 as non-member (expect not_member)', format($$select invite_to_group(%L, array['eeeeeeee-0000-0000-0000-000000000000'::uuid])::text$$, :'ge2'));
select t('F sets visibility as non-host (expect not_host)', format($$select set_group_visibility(%L, 'public')::text$$, :'ge'));
set request.jwt.claim.sub = '99999999-0000-0000-0000-000000000000';
select t('G (not a friend) sees ge (expect 0)', format($$select count(*)::text from groups where id=%L$$, :'ge'));
select t('G joins ge without code (expect group_not_found)', format($$select join_group(%L)::text$$, :'ge'));
set request.jwt.claim.sub = 'eeeeeeee-0000-0000-0000-000000000000';
select t('E invites G who is not a friend (expect 0)', format($$select invite_to_group(%L, array['99999999-0000-0000-0000-000000000000'::uuid])::text$$, :'ge2'));
select t('E invites F to approval group (expect 1)', format($$select invite_to_group(%L, array['ffffffff-0000-0000-0000-000000000000'::uuid])::text$$, :'ge2'));
set request.jwt.claim.sub = 'ffffffff-0000-0000-0000-000000000000';
select t('F sees own invite (expect 1)', format($$select count(*)::text from group_invites where group_id=%L$$, :'ge2'));
select t('F joins approval group when invited (expect approved)', format($$select join_group(%L)::text$$, :'ge2'));
set request.jwt.claim.sub = 'eeeeeeee-0000-0000-0000-000000000000';
select t('E makes ge public', format($$select set_group_visibility(%L, 'public')::text$$, :'ge'));
set request.jwt.claim.sub = '99999999-0000-0000-0000-000000000000';
select t('G sees ge once public (expect 1)', format($$select count(*)::text from groups where id=%L$$, :'ge'));
select block_user('eeeeeeee-0000-0000-0000-000000000000');
set request.jwt.claim.sub = 'eeeeeeee-0000-0000-0000-000000000000';
select t('E adds G who blocked E (expect cannot_add)', $$select send_friend_request('99999999-0000-0000-0000-000000000000')$$);
select block_user('ffffffff-0000-0000-0000-000000000000');
set request.jwt.claim.sub = 'ffffffff-0000-0000-0000-000000000000';
select t('F friendships after E blocked F (expect 0)', $$select count(*)::text from friendships$$);
set role authenticated;
set request.jwt.claim.sub = '88888888-0000-0000-0000-000000000000';
select t('H without a name creates group (expect verification_required)', format($$select create_group(%L,2,'open','public','')::text$$, :'s4'));
set role anon;
select t('anon set_my_name (expect permission denied)', $$select set_my_name('x')::text$$);

-- ───────── Host-entered showtimes (0004) ─────────
reset role;
select id as mv from movies where provider_id = 'tmdb-969681' \gset
select id as mv_old from movies where provider_id = 'tmdb-1300968' \gset
update movies set in_theaters = false where id = :'mv_old';
select id as th from theaters where provider_id = 'amc-lincoln-square-13' \gset
select (((now() at time zone 'America/New_York')::date + 2 + time '19:30') at time zone 'America/New_York') as slot \gset
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000000';
select t('A starts a group at a time they entered', format($$select (create_group_at(%L, %L, %L, 4, 'open', 'private', 'Lobby at 7:15') is not null)::text$$, :'mv', :'th', :'slot'));
select t('showtime created by host (expect host 1)', format($$select source || ' ' || count(*) from showtimes where movie_id=%L and theater_id=%L and starts_at=%L group by source$$, :'mv', :'th', :'slot'));
select t('A again for the same slot (expect already_in_group)', format($$select create_group_at(%L, %L, %L, 4, 'open', 'public', '')::text$$, :'mv', :'th', :'slot'));
select t('A in the past (expect invalid_time)', format($$select create_group_at(%L, %L, now() - interval '1 hour', 4, 'open', 'public', '')::text$$, :'mv', :'th'));
select t('A a month out (expect invalid_time)', format($$select create_group_at(%L, %L, now() + interval '30 days', 4, 'open', 'public', '')::text$$, :'mv', :'th'));
select t('A a film no longer playing (expect movie_unavailable)', format($$select create_group_at(%L, %L, %L, 4, 'open', 'public', '')::text$$, :'mv_old', :'th', :'slot'));
select t('A inserts a showtime directly (expect RLS violation)', format($$insert into showtimes (movie_id, theater_id, starts_at) values (%L, %L, now() + interval '1 day') returning 1$$, :'mv', :'th'));
set request.jwt.claim.sub = 'dddddddd-0000-0000-0000-000000000000';
select t('D picks the same film, theater and time', format($$select (create_group_at(%L, %L, %L, 4, 'open', 'public', '') is not null)::text$$, :'mv', :'th', :'slot'));
select t('one shared showtime for that slot (expect 1)', format($$select count(*)::text from showtimes where movie_id=%L and theater_id=%L and starts_at=%L$$, :'mv', :'th', :'slot'));
reset role;
select 'groups on that showtime (expect 2): ' || count(*) from groups g join showtimes s on s.id = g.showtime_id where s.movie_id = :'mv' and s.theater_id = :'th' and s.starts_at = :'slot';
set role authenticated;
set request.jwt.claim.sub = '88888888-0000-0000-0000-000000000000';
select t('H without an account (expect verification_required)', format($$select create_group_at(%L, %L, %L, 4, 'open', 'public', '')::text$$, :'mv', :'th', :'slot'));

-- ───────── Email accounts, friend links (0005) ─────────
set request.jwt.claim.sub = '99999999-0000-0000-0000-000000000000';
select my_friend_code() as gcode \gset
select t('G gets the same link twice (expect true)', format($$select (my_friend_code() = %L)::text$$, :'gcode'));
select t('G reads friend_links (expect permission denied)', $$select count(*)::text from friend_links$$);
select t('G adds self by link (expect cannot_add)', format($$select add_friend_by_link(%L)$$, :'gcode'));
select t('G previews own link (expect self)', format($$select friend_state from preview_friend_link(%L)$$, :'gcode'));
set request.jwt.claim.sub = '88888888-0000-0000-0000-000000000000';
select t('H without a name gets a link (expect verification_required)', $$select my_friend_code()$$);
select t('H without a name adds G (expect verification_required)', format($$select add_friend_by_link(%L)$$, :'gcode'));
set request.jwt.claim.sub = 'dddddddd-0000-0000-0000-000000000000';
select t('D previews G link (expect 9 none)', format($$select first_name || ' ' || coalesce(friend_state, 'none') from preview_friend_link(%L)$$, :'gcode'));
select t('D adds G by link (expect friends)', format($$select add_friend_by_link(%L)$$, :'gcode'));
select t('D and G are friends (expect friends)', $$select friend_state('99999999-0000-0000-0000-000000000000')$$);
select t('D adds G again (expect friends)', format($$select add_friend_by_link(%L)$$, :'gcode'));
select t('D unknown code (expect cannot_add)', $$select add_friend_by_link('nope')$$);
set request.jwt.claim.sub = 'eeeeeeee-0000-0000-0000-000000000000';
select t('E previews link of G, who blocked E (expect 0)', format($$select count(*)::text from preview_friend_link(%L)$$, :'gcode'));
select t('E adds G, who blocked E (expect cannot_add)', format($$select add_friend_by_link(%L)$$, :'gcode'));
set request.jwt.claim.sub = 'ffffffff-0000-0000-0000-000000000000';
select t('F requests G in the app (expect outgoing)', $$select send_friend_request('99999999-0000-0000-0000-000000000000')$$);
select t('F then opens G link (expect friends)', format($$select add_friend_by_link(%L)$$, :'gcode'));
select t('one F-G friendship row, accepted (expect 1 accepted)', $$select count(*) || ' ' || min(status::text) from friendships where '99999999-0000-0000-0000-000000000000' in (requester_id, addressee_id) and auth.uid() in (requester_id, addressee_id)$$);
set request.jwt.claim.sub = '99999999-0000-0000-0000-000000000000';
select t('G resets link (expect true)', format($$select (reset_friend_code() <> %L)::text$$, :'gcode'));
select my_friend_code() as gcode2 \gset
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000000';
select t('C uses G old link (expect cannot_add)', format($$select add_friend_by_link(%L)$$, :'gcode'));
set role anon;
select t('anon previews G new link (expect 1)', format($$select count(*)::text from preview_friend_link(%L)$$, :'gcode2'));
select t('anon adds by link (expect permission denied)', format($$select add_friend_by_link(%L)$$, :'gcode2'));
select t('anon my_friend_code (expect permission denied)', $$select my_friend_code()$$);
-- Real showtimes (0006): only the sync function (service role) prunes, and times with a group stay.
select t('anon prunes showtimes (expect permission denied)', format($$select prune_provider_showtimes(%L, '{}', now(), now() + interval '30 days')::text$$, (select theater_id from showtimes where id = :'s1')));
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000000';
select t('A prunes showtimes (expect permission denied)', format($$select prune_provider_showtimes(%L, '{}', now(), now() + interval '30 days')::text$$, (select theater_id from showtimes where id = :'s1')));
select t('A reads showtime_syncs (expect 0)', $$select count(*)::text from showtime_syncs$$);
set role service_role;
select t('service prunes s1 theater (expect >0)', format($$select (prune_provider_showtimes(%L, '{}', now(), now() + interval '30 days') > 0)::text$$, (select theater_id from showtimes where id = :'s1')));
select t('s1 has a group, so it stays (expect 1)', format($$select count(*)::text from showtimes where id = %L$$, :'s1'));
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000000';
select t('A refreshes the film list (expect permission denied)', $$select refresh_movie_list()::text$$);
set role service_role;
select t('service refreshes the film list (expect >0)', $$select (refresh_movie_list() > 0)::text$$);
select t('films without showtimes or groups drop off (expect 0)', $$select count(*)::text from movies m where in_theaters and not exists (select 1 from showtimes s where s.movie_id = m.id and s.starts_at > now())$$);
select t('the busiest film is ranked first (expect true)', $$select (rank = 1)::text from movies m order by (select count(*) from showtimes s where s.movie_id = m.id and s.source = 'provider' and s.starts_at > now()) desc limit 1$$);
-- All theaters by ZIP (0008): nearest first, unknown ZIP gives nothing, anyone can ask.
reset role;
insert into auth.users (id) values ('12121212-0000-0000-0000-000000000000');
set role anon;
reset request.jwt.claim.sub;
select t('anon: nearest to 10023 is Lincoln Square (expect AMC Lincoln Square 13)', $$select t.name from nearest_theaters('10023') n join theaters t on t.id = n.theater_id limit 1$$);
select t('anon: 10 nearest (expect 10)', $$select count(*)::text from nearest_theaters('10023')$$);
select t('anon: nearest to 10005, any chain, is the Alamo (expect Alamo Drafthouse Lower Manhattan)', $$select t.name from nearest_theaters('10005') n join theaters t on t.id = n.theater_id limit 1$$);
select t('anon: only AMC near 10005 (expect AMC Village 7)', $$select t.name from nearest_theaters('10005', 10, array['amc']) n join theaters t on t.id = n.theater_id limit 1$$);
select t('anon: Regal + Alamo near 10005, 4 of them (expect alamo,regal)', $$select string_agg(distinct t.chain, ',' order by t.chain) from nearest_theaters('10005', 4, array['regal','alamo']) n join theaters t on t.id = n.theater_id$$);
select t('anon: empty chain list means all (expect 10)', $$select count(*)::text from nearest_theaters('10023', 10, '{}')$$);
select t('anon: every theater has a known chain (expect 1237)', $$select count(*)::text from theaters where chain in ('amc','regal','cinemark','alamo') and provider_id !~ '^demo'$$);
select t('anon: unknown ZIP (expect 0)', $$select count(*)::text from nearest_theaters('00000')$$);
select t('anon: Phoenix theaters use Phoenix time (expect America/Phoenix)', $$select t.tz from nearest_theaters('85016') n join theaters t on t.id = n.theater_id limit 1$$);
select t('anon: note a pick, no Vault secrets here (expect ok false)', $$select note_theater_pick((select id from theaters where provider_id = 'amc-el-paso-16'))::text$$);
select t('anon: picked_at set (expect true)', $$select (picked_at is not null)::text from theaters where provider_id = 'amc-el-paso-16'$$);
-- Usernames (0008).
select t('anon: user_a taken (expect false)', $$select username_available('user_a')::text$$);
select t('anon: @New_Name free, any case (expect true)', $$select username_available('@New_Name')::text$$);
select t('anon: bad username (expect false)', $$select username_available('no spaces!')::text$$);
select t('anon: find_user (expect permission denied)', $$select count(*)::text from find_user('user_a')$$);
set role authenticated;
set request.jwt.claim.sub = '12121212-0000-0000-0000-000000000000';
select t('K without a profile is not an account (expect false)', $$select is_verified()::text$$);
select t('K takes user_a (expect username_taken)', $$select set_my_profile('Cal', 'Smith', 'user_a')::text$$);
select t('K bad username (expect invalid_username)', $$select set_my_profile('Cal', 'Smith', 'a')::text$$);
select t('K sets name + @Cal.S (expect ok)', $$select set_my_profile('Cal', 'smith', '@Cal.S')::text$$);
select t('K is an account now, saved lower case (expect true cal.s S)', $$select is_verified()::text || ' ' || username || ' ' || last_initial from profiles where id = auth.uid()$$);
select t('K sets username directly (expect permission denied)', $$update profiles set username = 'zzz' where id = auth.uid() returning 1$$);
select t('K finds user_d (expect D none)', $$select first_name || ' ' || coalesce(friend_state, 'none') from find_user('USER_D')$$);
select t('K finds self (expect self)', $$select friend_state from find_user('cal.s')$$);
select t('K adds D by username (expect outgoing)', $$select send_friend_request((select id from find_user('user_d')))$$);

-- One-step sign-up (0008): name + username sent with the email become the profile on confirmation.
reset role;
insert into auth.users (id, raw_user_meta_data) values
  ('13131313-0000-0000-0000-000000000000', '{"first_name":" Sam ","last_name":"rivera","username":"@Sam.R"}'),
  ('14141414-0000-0000-0000-000000000000', '{"first_name":"Tia","last_name":"","username":"user_a"}');
select t('signup: nothing before the email is confirmed (expect ok |)',
  $$select coalesce(first_name,'') || '|' || coalesce(username,'') from profiles where id = '13131313-0000-0000-0000-000000000000'$$);
update auth.users set email_confirmed_at = now() where id in ('13131313-0000-0000-0000-000000000000', '14141414-0000-0000-0000-000000000000');
select t('signup: confirmed → profile filled (expect ok Sam|R|sam.r)',
  $$select first_name || '|' || last_initial || '|' || username from profiles where id = '13131313-0000-0000-0000-000000000000'$$);
select t('signup: taken username leaves profile blank (expect ok |)',
  $$select coalesce(first_name,'') || '|' || coalesce(username,'') from profiles where id = '14141414-0000-0000-0000-000000000000'$$);

-- ───────── Chats: direct messages and read markers (0009) ─────────
set role authenticated;
set request.jwt.claim.sub = 'dddddddd-0000-0000-0000-000000000000';
select t('D messages friend G, sealed (expect 1)', format($$insert into direct_messages (sender_id, recipient_id, sealed) values (auth.uid(), '99999999-0000-0000-0000-000000000000', %L) returning 1$$, :'env'));
select t('D messages G in plain text (expect check violation)', $$insert into direct_messages (sender_id, recipient_id, body) values (auth.uid(), '99999999-0000-0000-0000-000000000000', 'popcorn?') returning 1$$);
select t('D messages non-friend E (expect RLS violation)', format($$insert into direct_messages (sender_id, recipient_id, sealed) values (auth.uid(), 'eeeeeeee-0000-0000-0000-000000000000', %L) returning 1$$, :'env'));
select t('D sends as G (expect RLS violation)', format($$insert into direct_messages (sender_id, recipient_id, sealed) values ('99999999-0000-0000-0000-000000000000', auth.uid(), %L) returning 1$$, :'env'));
select t('D edits own message (expect denied)', $$update direct_messages set sealed = '{}' returning 1$$);
select mark_chat_read('dm', '99999999-0000-0000-0000-000000000000');
select mark_chat_read('dm', '99999999-0000-0000-0000-000000000000');
select t('D marked DM read twice: one row (expect 1)', $$select count(*)::text from chat_reads$$);
select mark_chat_read('x', gen_random_uuid());
select t('D marks a bogus kind: still one row (expect 1)', $$select count(*)::text from chat_reads$$);
set request.jwt.claim.sub = '99999999-0000-0000-0000-000000000000';
select t('G reads DM from D: ciphertext only (expect Y2lwaGVy null)', $$select (sealed->>'c') || ' ' || coalesce(body, 'null') from direct_messages where sender_id = 'dddddddd-0000-0000-0000-000000000000'$$);
select t('G sees no read markers of D (expect 0)', $$select count(*)::text from chat_reads$$);
set request.jwt.claim.sub = 'eeeeeeee-0000-0000-0000-000000000000';
select t('E sees nobody else''s DMs (expect 0)', $$select count(*)::text from direct_messages$$);
select t('E messages F whom E blocked (expect RLS violation)', format($$insert into direct_messages (sender_id, recipient_id, sealed) values (auth.uid(), 'ffffffff-0000-0000-0000-000000000000', %L) returning 1$$, :'env'));

-- ───────── Device keys (0010) ─────────
set request.jwt.claim.sub = 'dddddddd-0000-0000-0000-000000000000';
select t('D registers a device (expect ok)', $$select register_device_key('d0000000-0000-0000-0000-000000000001', 'RGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGQ=')::text$$);
select t('D registers it again (expect ok)', $$select register_device_key('d0000000-0000-0000-0000-000000000001', 'RGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGQ=')::text$$);
select t('D swaps that device''s key (expect invalid_device)', $$select register_device_key('d0000000-0000-0000-0000-000000000001', 'WFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFg=')::text$$);
select t('D registers a bad key (expect check violation)', $$select register_device_key(gen_random_uuid(), 'not-a-key')::text$$);
select t('D inserts a key directly (expect denied)', $$insert into device_keys (device_id, user_id, public_key) values (gen_random_uuid(), auth.uid(), 'RGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGQ=') returning 1$$);
do $$ begin for i in 1..12 loop perform register_device_key(gen_random_uuid(), 'RGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGQ='); end loop; end $$;
select t('D keeps 10 devices at most (expect 10)', $$select count(*)::text from device_keys where user_id = auth.uid()$$);
set request.jwt.claim.sub = '99999999-0000-0000-0000-000000000000';
select t('G (friend) sees D''s keys (expect 10)', $$select count(*)::text from device_keys where user_id = 'dddddddd-0000-0000-0000-000000000000'$$);
select t('G takes D''s device id (expect invalid_device)', $$select register_device_key((select device_id from device_keys where user_id = 'dddddddd-0000-0000-0000-000000000000' limit 1), 'RGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGQ=')::text$$);
set request.jwt.claim.sub = '88888888-0000-0000-0000-000000000000';
select t('H (stranger) sees D''s keys (expect 0)', $$select count(*)::text from device_keys where user_id = 'dddddddd-0000-0000-0000-000000000000'$$);
set role anon;
select t('anon reads keys (expect denied)', $$select count(*)::text from device_keys$$);
set role authenticated;
reset role;
