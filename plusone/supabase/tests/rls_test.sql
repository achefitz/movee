\set QUIET 1
\pset tuples_only on
create function public.t(label text, q text) returns text language plpgsql as $f$
declare r text; begin execute q into r; return label || ': ok ' || coalesce(r, ''); exception when others then return label || ': ERR ' || sqlerrm; end $f$;
grant execute on function public.t to anon, authenticated;
insert into auth.users values ('aaaaaaaa-0000-0000-0000-000000000000'),('bbbbbbbb-0000-0000-0000-000000000000'),('cccccccc-0000-0000-0000-000000000000'),('dddddddd-0000-0000-0000-000000000000');
update profiles set verification_status='verified', first_name = upper(left(id::text,1)) where id::text not like 'c%';
select id as s1 from showtimes where starts_at > now() + interval '1 day' order by provider_id limit 1 \gset
select id as s2 from showtimes where starts_at > now() + interval '1 day' order by provider_id offset 1 limit 1 \gset
set role authenticated;
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000000';
select t('unverified C creates group (expect verification_required)', format($$select create_group(%L,2,'open','public','hi')::text$$, :'s1'));
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000000';
select create_group(:'s1', 2, 'open', 'public', 'Meet at concessions') as g1 \gset
select create_group(:'s2', 4, 'approval', 'private', '') as g2 \gset
select t('A creates 2nd group same showtime (expect already_in_group)', format($$select create_group(%L,2,'open','public','')::text$$, :'s1'));
select t('A updates own verification (expect denied)', $$update profiles set verification_status='verified' where id=auth.uid() returning 1$$);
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
select t('B sends in g1', format($$insert into messages (group_id,user_id,body) values (%L, auth.uid(), 'hey') returning 1$$, :'g1'));
select t('B posts seat G9', format($$update group_members set seat='G9' where group_id=%L and user_id=auth.uid() returning seat$$, :'g1'));
select t('B bad seat (expect check violation)', format($$update group_members set seat='nope' where group_id=%L and user_id=auth.uid() returning seat$$, :'g1'));
select t('B changes own status (expect denied)', format($$update group_members set status='approved' where group_id=%L and user_id=auth.uid() returning 1$$, :'g2'));
set request.jwt.claim.sub = 'dddddddd-0000-0000-0000-000000000000';
select t('D joins full g1 (expect group_full)', format($$select join_group(%L)::text$$, :'g1'));
select t('D reads g1 chat as non-member (expect 0)', format($$select count(*)::text from messages where group_id=%L$$, :'g1'));
select t('D sees g1 members (expect 2)', format($$select count(*)::text from group_members where group_id=%L$$, :'g1'));
select t('D sends to g1 (expect RLS violation)', format($$insert into messages (group_id,user_id,body) values (%L, auth.uid(), 'x') returning 1$$, :'g1'));
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000000';
select t('A sees pending B in g2 (expect 1)', format($$select count(*)::text from group_members where group_id=%L and status='pending'$$, :'g2'));
select t('A approves B', format($$select respond_to_request(%L,'bbbbbbbb-0000-0000-0000-000000000000',true)::text$$, :'g2'));
select t('A reads g1 chat (expect 3: note, join, hey)', format($$select count(*)::text from messages where group_id=%L$$, :'g1'));
select block_user('bbbbbbbb-0000-0000-0000-000000000000');
select t('A reads g1 chat after blocking B (expect 1)', format($$select count(*)::text from messages where group_id=%L$$, :'g1'));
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
reset role; update profiles set verification_status='verified' where id::text like 'c%'; set role authenticated;
select t('C preview invite', format($$select (member_count||'/'||capacity) from preview_invite(%L)$$, :'code'));
set request.jwt.claim.sub = 'dddddddd-0000-0000-0000-000000000000';
select t('D (blocked A) joins g2 with code (expect cannot_join)', format($$select join_group(%L,%L)::text$$, :'g2', :'code'));
set role anon;
select t('anon reads movies (expect 6)', $$select count(*)::text from movies$$);
select t('anon reads groups (expect denied or 0)', $$select count(*)::text from groups$$);

-- ───────── Friends, contact matching, friends-first private groups (0002) ─────────
reset role;
insert into auth.users (id, phone, phone_confirmed_at) values
  ('eeeeeeee-0000-0000-0000-000000000000', '12125550001', now()),
  ('ffffffff-0000-0000-0000-000000000000', '12125550002', now()),
  ('99999999-0000-0000-0000-000000000000', '12125550003', null);
update profiles set verification_status='verified', first_name = upper(left(id::text,1)) where id::text ~ '^(e|f|9)';
select 'phone hashes stored (expect 2): ' || count(*) from phone_hashes where user_id::text ~ '^(e|f|9)';
select phone_hash('+1 (212) 555-0002') as hf, phone_hash('12125550003') as hg \gset
select id as s3 from showtimes where starts_at > now() + interval '1 day' order by provider_id offset 2 limit 1 \gset
select id as s4 from showtimes where starts_at > now() + interval '1 day' order by provider_id offset 3 limit 1 \gset
set role authenticated;
set request.jwt.claim.sub = 'eeeeeeee-0000-0000-0000-000000000000';
select t('E reads phone_hashes (expect 0)', $$select count(*)::text from phone_hashes$$);
select t('E calls phone_hash (expect permission denied)', $$select phone_hash('1')$$);
select t('E matches F, unconfirmed G, stranger (expect 1, F)', format($$select count(*) || ' ' || string_agg(left(id::text,1), '') from match_contacts(array[%L, %L, repeat('0',64)])$$, :'hf', :'hg'));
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
set role anon;
select t('anon match_contacts (expect permission denied)', $$select count(*)::text from match_contacts(array['x'])$$);
