-- Chats tab: one-on-one messages between friends, and what you've read (group chats and DMs).

-- ───────────────────────── Direct messages ─────────────────────────
create table public.direct_messages (
  id bigint generated always as identity primary key,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now(),
  check (sender_id <> recipient_id)
);
create index direct_messages_pair on public.direct_messages (least(sender_id, recipient_id), greatest(sender_id, recipient_id), created_at desc);
create index direct_messages_recipient on public.direct_messages (recipient_id, created_at desc);
create index direct_messages_sender on public.direct_messages (sender_id, created_at desc);

alter table public.direct_messages enable row level security;
-- You see messages you sent or received, except with someone either of you blocked.
create policy "dm read" on public.direct_messages for select to authenticated using (
  auth.uid() in (sender_id, recipient_id)
  and not public.blocked_either_way(sender_id, recipient_id)
);
-- You can message friends only, as yourself, with an account.
create policy "dm send" on public.direct_messages for insert to authenticated with check (
  sender_id = auth.uid()
  and public.is_verified()
  and public.friend_state(recipient_id) = 'friends'
  and not public.blocked_either_way(sender_id, recipient_id)
);
revoke update, delete on public.direct_messages from anon, authenticated;
revoke all on public.direct_messages from anon;

-- ───────────────────────── Read markers ─────────────────────────
-- One row per chat you've opened: kind 'group' (thread_id = group id) or 'dm' (thread_id = the other person).
create table public.chat_reads (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('group', 'dm')),
  thread_id uuid not null,
  read_at timestamptz not null default now(),
  primary key (user_id, kind, thread_id)
);
alter table public.chat_reads enable row level security;
create policy "reads own" on public.chat_reads for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.chat_reads from anon;

-- Marks a chat read up to now. Upsert in one call.
create function public.mark_chat_read(p_kind text, p_thread_id uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.chat_reads (user_id, kind, thread_id, read_at)
  select auth.uid(), p_kind, p_thread_id, now() where auth.uid() is not null and p_kind in ('group', 'dm')
  on conflict (user_id, kind, thread_id) do update set read_at = excluded.read_at;
$$;
revoke execute on function public.mark_chat_read from anon, public;
grant execute on function public.mark_chat_read to authenticated;

alter publication supabase_realtime add table public.direct_messages;
