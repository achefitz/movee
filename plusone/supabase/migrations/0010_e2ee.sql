-- End-to-end encrypted chat. Each device makes its own key pair and keeps the secret key on the device;
-- only public keys come here. Messages are encrypted on the sender's device, once per recipient device,
-- so the database (and whoever runs it) only ever holds ciphertext.
--
-- Envelope stored in `sealed` (all base64):
--   { "v": 1, "n": nonce, "c": secretbox(body, nonce, k), "d": sender device id,
--     "k": { "<recipient device id>": nonce2 || box(k, nonce2, recipient public key, sender secret key) } }

-- ───────────────────────── Device public keys ─────────────────────────
create table public.device_keys (
  device_id uuid primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- An X25519 public key: 32 bytes, base64.
  public_key text not null check (public_key ~ '^[A-Za-z0-9+/]{43}=$'),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index device_keys_user on public.device_keys (user_id, last_seen_at desc);

-- Whether you and `other` are both going in the same (live) group.
create function public.shares_group(other uuid, uid uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_members a
    join public.group_members b on b.group_id = a.group_id
    join public.groups g on g.id = a.group_id
    where a.user_id = uid and b.user_id = other and a.status = 'approved' and b.status = 'approved' and g.cancelled_at is null
  );
$$;
revoke execute on function public.shares_group from anon, public;
grant execute on function public.shares_group to authenticated;

alter table public.device_keys enable row level security;
-- Public keys of the people you can message: yourself, friends, people in your groups.
create policy "keys read" on public.device_keys for select to authenticated using (
  user_id = auth.uid()
  or (
    (public.friend_state(user_id) = 'friends' or public.shares_group(user_id))
    and not public.blocked_either_way(auth.uid(), user_id)
  )
);
revoke insert, update, delete on public.device_keys from anon, authenticated;
revoke all on public.device_keys from anon;

-- Registers this device's public key (or notes it's still in use). A device's key never changes:
-- a device that lost its secret makes a new device id. Keeps your 10 most recently used devices.
create function public.register_device_key(p_device_id uuid, p_public_key text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'verification_required'; end if;
  if exists (select 1 from public.device_keys where device_id = p_device_id and (user_id <> auth.uid() or public_key <> p_public_key)) then
    raise exception 'invalid_device';
  end if;
  insert into public.device_keys (device_id, user_id, public_key) values (p_device_id, auth.uid(), p_public_key)
  on conflict (device_id) do update set last_seen_at = now();
  delete from public.device_keys where user_id = auth.uid() and device_id not in (
    select device_id from public.device_keys where user_id = auth.uid() order by last_seen_at desc limit 10
  );
end $$;
revoke execute on function public.register_device_key from anon, public;
grant execute on function public.register_device_key to authenticated;

-- ───────────────────────── Sealed messages ─────────────────────────
-- What a sealed envelope must look like (the server can't check the cryptography, only the shape).
create function public.is_envelope(e jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(e) = 'object' and e ? 'n' and e ? 'c' and e ? 'd'
    and jsonb_typeof(e -> 'k') = 'object' and pg_column_size(e) <= 65536;
$$;

-- Group chats: people's messages are sealed; only the server's own notes ("Maya joined the group") are plain.
-- NOT VALID: messages sent before this stay as they were.
alter table public.messages add column sealed jsonb;
alter table public.messages alter column body drop not null;
alter table public.messages add constraint messages_sealed check (
  (kind = 'system' and body is not null and sealed is null)
  or (kind = 'text' and body is null and sealed is not null and public.is_envelope(sealed))
) not valid;

-- One-on-one chats: always sealed.
alter table public.direct_messages add column sealed jsonb;
alter table public.direct_messages alter column body drop not null;
alter table public.direct_messages add constraint direct_messages_sealed check (
  body is null and sealed is not null and public.is_envelope(sealed)
) not valid;

-- The host's note stays on the group (shown on its page) instead of being posted into the chat in plain text.
create or replace function public.create_group(
  p_showtime_id uuid,
  p_capacity int,
  p_join_mode public.join_mode,
  p_visibility public.group_visibility,
  p_note text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if not public.is_verified() then raise exception 'verification_required'; end if;
  if not exists (select 1 from public.showtimes where id = p_showtime_id and starts_at > now()) then
    raise exception 'showtime_unavailable';
  end if;
  if exists (
    select 1 from public.group_members m join public.groups g on g.id = m.group_id
    where m.user_id = auth.uid() and m.status in ('approved', 'pending')
      and g.showtime_id = p_showtime_id and g.cancelled_at is null
  ) then raise exception 'already_in_group_for_showtime'; end if;

  insert into public.groups (showtime_id, host_id, visibility, join_mode, capacity, note, invite_code)
  values (p_showtime_id, auth.uid(), p_visibility, p_join_mode, p_capacity, nullif(trim(p_note), ''),
          encode(extensions.gen_random_bytes(6), 'hex'))
  returning id into v_id;

  insert into public.group_members (group_id, user_id, status) values (v_id, auth.uid(), 'approved');
  return v_id;
end $$;
