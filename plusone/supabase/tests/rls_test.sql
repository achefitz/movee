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
select t('unverified C creates group (expect verification_required)', format($$select create_group(%L,2,'open','public','{}','hi')::text$$, :'s1'));
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000000';
select create_group(:'s1', 2, 'open', 'public', '{Drinks after}', 'Meet at concessions') as g1 \gset
select create_group(:'s2', 4, 'approval', 'private', '{}', '') as g2 \gset
select t('A creates 2nd group same showtime (expect already_in_group)', format($$select create_group(%L,2,'open','public','{}','')::text$$, :'s1'));
select t('A updates own verification (expect denied)', $$update profiles set verification_status='verified' where id=auth.uid() returning 1$$);
select t('A direct insert into group_members (expect denied)', format($$insert into group_members values (%L, auth.uid(), 'approved') returning 1$$, :'g2'));
select invite_code as code from groups where id = :'g2' \gset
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
