-- ChaosHub v0.69.6: Server-verified Discord ranks + party_room DEV spoofing hotfix.
-- Backward-compatible with v0.69.5 clients (p_session_token defaults to NULL -> rank 'free', isDev false).

create schema if not exists private;

create table if not exists public.premium_grants (
  discord_id text primary key check (discord_id ~ '^\d{17,20}$'),
  created_at timestamptz not null default pg_catalog.now()
);

create table if not exists public.promo_leases (
  discord_id text primary key check (discord_id ~ '^\d{17,20}$'),
  puuid_hash text not null unique,
  last_seen  timestamptz not null default pg_catalog.now(),
  expires_at timestamptz not null
);

create table if not exists public.rank_sessions (
  token_hash text primary key,
  discord_id text not null check (discord_id ~ '^\d{17,20}$'),
  expires_at timestamptz not null
);

create table if not exists public.rank_bans (
  discord_id text primary key check (discord_id ~ '^\d{17,20}$'),
  created_at timestamptz not null default pg_catalog.now()
);

create table if not exists public.rank_audit (
  id     bigint generated always as identity primary key,
  actor  text not null,
  action text not null,
  target text not null,
  at     timestamptz not null default pg_catalog.now()
);

create table if not exists private.rank_rate_limits (
  bucket   text primary key,
  hits     integer not null default 0,
  reset_at timestamptz not null
);

create index if not exists rank_sessions_expires_at_idx on public.rank_sessions (expires_at);
create index if not exists promo_leases_expires_at_idx on public.promo_leases (expires_at);
create index if not exists rank_audit_at_idx on public.rank_audit (at desc);
create index if not exists rank_rate_limits_reset_at_idx on private.rank_rate_limits (reset_at);

do $$
declare
  t text;
begin
  foreach t in array array['premium_grants','promo_leases','rank_sessions','rank_bans','rank_audit'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

alter table private.rank_rate_limits enable row level security;
alter table private.rank_rate_limits force row level security;
revoke all on private.rank_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on private.rank_rate_limits to service_role;

-- Single source of truth for ranks. DEV is a constant, never a table row.
create or replace function public.rank_of(p_discord_id text)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when p_discord_id = '852669917454139482' then 'dev'
    when exists (select 1 from public.premium_grants g where g.discord_id = p_discord_id) then 'premium'
    when exists (select 1 from public.rank_bans b where b.discord_id = p_discord_id) then 'free'
    when exists (select 1 from public.promo_leases l
                 where l.discord_id = p_discord_id and l.expires_at > pg_catalog.now()) then 'premium_promo'
    else 'free'
  end
$$;
revoke all on function public.rank_of(text) from public, anon, authenticated;
grant execute on function public.rank_of(text) to service_role;

-- Atomic fixed-window rate limit helper (callable only by service_role).
create or replace function public.check_rank_rate_limit(
  p_bucket text,
  p_max integer,
  p_window_secs integer
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now  timestamptz := pg_catalog.now();
  v_hits integer;
begin
  if p_bucket is null or pg_catalog.length(p_bucket) = 0 or pg_catalog.length(p_bucket) > 160 then
    return false;
  end if;

  delete from private.rank_rate_limits where reset_at < v_now - interval '5 minutes';

  insert into private.rank_rate_limits (bucket, hits, reset_at)
  values (p_bucket, 1, v_now + pg_catalog.make_interval(secs => greatest(10, p_window_secs)))
  on conflict (bucket) do update set
    hits = case
      when private.rank_rate_limits.reset_at <= v_now then 1
      else private.rank_rate_limits.hits + 1
    end,
    reset_at = case
      when private.rank_rate_limits.reset_at <= v_now
        then v_now + pg_catalog.make_interval(secs => greatest(10, p_window_secs))
      else private.rank_rate_limits.reset_at
    end
  returning hits into v_hits;

  return v_hits <= greatest(1, p_max);
end;
$$;
revoke all on function public.check_rank_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.check_rank_rate_limit(text, integer, integer) to service_role;

-- Resolve verified discord_id strictly from a server-issued session token (never client p_discord_id).
create or replace function private.session_discord_id(p_token text)
returns text
language sql
stable
set search_path = ''
as $$
  select s.discord_id
  from public.rank_sessions s
  where p_token is not null
    and pg_catalog.btrim(p_token) ~ '^[0-9a-f]{64}$'
    and s.token_hash = pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.btrim(p_token), 'UTF8')), 'hex')
    and s.expires_at > pg_catalog.now()
  limit 1
$$;
revoke all on function private.session_discord_id(text) from public, anon, authenticated;

-- Purge any pre-existing unverified discord_id values in active ephemeral rooms.
update private.party_room_members set discord_id = null where discord_id is not null;

-- Rebuild party_snapshot: rank & isDev derived strictly from verified discord_id via public.rank_of().
create or replace function private.party_snapshot(p_code text, p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room      private.party_rooms%ROWTYPE;
  v_me        private.party_room_members%ROWTYPE;
  v_members   jsonb;
  v_can_start boolean;
  v_my_rank   text;
begin
  select * into v_room from private.party_rooms where code = p_code;
  if not found then
    raise exception 'room_denied' using errcode = 'P0001';
  end if;

  select * into v_me
  from private.party_room_members
  where room_code = p_code and member_token = p_token;
  if not found then
    raise exception 'room_denied' using errcode = 'P0001';
  end if;

  v_my_rank := case
    when v_me.discord_id is not null then public.rank_of(v_me.discord_id)
    else 'free'
  end;

  v_can_start :=
    (v_room.leader_token = p_token)
    or v_room.everyone_can_start
    or (v_me.label = any(v_room.leader_whitelist));

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'slot', m.slot,
        'label', m.label,
        'ready', m.ready,
        'isLeader', (m.member_token = v_room.leader_token),
        'isSelf', (m.member_token = p_token),
        'canStart', (
          (m.member_token = v_room.leader_token)
          or v_room.everyone_can_start
          or (m.label = any(v_room.leader_whitelist))
        ),
        'avatarUrl', m.avatar_url,
        'riotName', m.riot_name,
        'bgSkinId', m.bg_skin_id,
        'discordId', m.discord_id,
        'rank', r.rank_val,
        'isDev', (r.rank_val = 'dev'),
        'lastSeen', m.last_seen
      ) order by m.slot asc
    ),
    '[]'::jsonb
  ) into v_members
  from private.party_room_members m
  cross join lateral (
    select case
      when m.discord_id is not null then public.rank_of(m.discord_id)
      else 'free'
    end as rank_val
  ) r
  where m.room_code = p_code;

  return pg_catalog.jsonb_build_object(
    'code', v_room.code,
    'maxSlots', v_room.max_slots,
    'locked', v_room.locked,
    'everyoneCanStart', v_room.everyone_can_start,
    'leaderWhitelist', pg_catalog.to_jsonb(v_room.leader_whitelist),
    'actionSeq', v_room.action_seq,
    'lastAction', v_room.last_action,
    'expiresAt', v_room.expires_at,
    'mySlot', v_me.slot,
    'isLeader', (v_room.leader_token = p_token),
    'canStart', v_can_start,
    'myRank', v_my_rank,
    'members', v_members
  );
end;
$$;
revoke all on function private.party_snapshot(text, text) from public, anon, authenticated;

-- Drop old overload signatures so PostgREST resolves unambiguously with or without p_session_token.
drop function if exists public.party_create(text, integer, boolean, text, text, integer, text);
drop function if exists private.party_create(text, integer, boolean, text, text, integer, text);
drop function if exists public.party_join(text, text, text, text, integer, text);
drop function if exists private.party_join(text, text, text, text, integer, text);
drop function if exists public.party_poll(text, text, boolean, text, text, text, integer, text);
drop function if exists private.party_poll(text, text, boolean, text, text, text, integer, text);
drop function if exists public.party_sync_lobby(text, text, integer, boolean, text, text, text, integer, text);
drop function if exists private.party_sync_lobby(text, text, integer, boolean, text, text, text, integer, text);

create or replace function private.party_create(
  p_label text,
  p_max_slots integer default 5,
  p_everyone_can_start boolean default false,
  p_avatar_url text default null,
  p_riot_name text default null,
  p_bg_skin_id integer default null,
  p_discord_id text default null,
  p_session_token text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code       text;
  v_token      text;
  v_slots      integer := greatest(2, least(5, coalesce(p_max_slots, 5)));
  v_label      text := private.party_clean_label(p_label, 'Lider');
  v_avatar     text := private.party_clean_avatar(p_avatar_url);
  v_riot       text := nullif(private.party_clean_label(p_riot_name, ''), '');
  v_bg         integer := case when p_bg_skin_id is not null and p_bg_skin_id >= 1000 and p_bg_skin_id <= 9999999 then p_bg_skin_id else null end;
  -- Ignore client-supplied p_discord_id completely; trust only server-verified rank session!
  v_discord_id text := private.session_discord_id(p_session_token);
begin
  perform private.party_housekeep(null);
  v_code  := private.party_gen_code();
  v_token := pg_catalog.encode(extensions.gen_random_bytes(16), 'hex');

  insert into private.party_rooms (code, leader_token, max_slots, locked, everyone_can_start)
  values (v_code, v_token, v_slots, false, coalesce(p_everyone_can_start, false));

  insert into private.party_room_members (room_code, member_token, slot, label, ready, last_seen, avatar_url, riot_name, bg_skin_id, discord_id)
  values (v_code, v_token, 1, v_label, true, pg_catalog.now(), v_avatar, v_riot, v_bg, v_discord_id);

  return private.party_snapshot(v_code, v_token) || pg_catalog.jsonb_build_object('memberToken', v_token);
end;
$$;

create or replace function private.party_join(
  p_code text,
  p_label text,
  p_avatar_url text default null,
  p_riot_name text default null,
  p_bg_skin_id integer default null,
  p_discord_id text default null,
  p_session_token text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code       text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_code, '')));
  v_room       private.party_rooms%ROWTYPE;
  v_slot       integer;
  v_token      text;
  v_label      text := private.party_clean_label(p_label, 'Gracz');
  v_avatar     text := private.party_clean_avatar(p_avatar_url);
  v_riot       text := nullif(private.party_clean_label(p_riot_name, ''), '');
  v_bg         integer := case when p_bg_skin_id is not null and p_bg_skin_id >= 1000 and p_bg_skin_id <= 9999999 then p_bg_skin_id else null end;
  -- Ignore client-supplied p_discord_id completely; trust only server-verified rank session!
  v_discord_id text := private.session_discord_id(p_session_token);
  v_norm_riot  text := private.party_norm_key(v_riot);
  v_norm_lbl   text := private.party_norm_key(v_label);
  v_was_leader boolean := false;
begin
  if v_code !~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$' then
    raise exception 'room_denied' using errcode = 'P0001';
  end if;

  perform private.party_housekeep(v_code);

  select * into v_room from private.party_rooms where code = v_code for update;
  if not found or v_room.locked then
    raise exception 'room_denied' using errcode = 'P0001';
  end if;

  -- Never allow an unverified caller to delete or steal leadership from a verified Discord member.
  select exists (
    select 1 from private.party_room_members m
    where m.room_code = v_code
      and m.member_token = v_room.leader_token
      and (
        (v_discord_id is not null and m.discord_id = v_discord_id)
        or (
          m.discord_id is null
          and (
            (v_norm_riot <> '' and private.party_norm_key(m.riot_name) = v_norm_riot)
            or (v_norm_lbl <> '' and v_norm_lbl not in ('gracz', 'lider') and private.party_norm_key(m.label) = v_norm_lbl)
          )
        )
      )
  ) into v_was_leader;

  delete from private.party_room_members m
  where m.room_code = v_code
    and (
      (v_discord_id is not null and m.discord_id = v_discord_id)
      or (
        m.discord_id is null
        and (
          (v_norm_riot <> '' and private.party_norm_key(m.riot_name) = v_norm_riot)
          or (v_norm_lbl <> '' and v_norm_lbl not in ('gracz', 'lider') and private.party_norm_key(m.label) = v_norm_lbl)
        )
      )
    );

  select s into v_slot
  from pg_catalog.generate_series(1, v_room.max_slots) as s
  where not exists (
    select 1 from private.party_room_members m
    where m.room_code = v_code and m.slot = s
  )
  order by s asc
  limit 1;

  if v_slot is null then
    raise exception 'room_denied' using errcode = 'P0001';
  end if;

  v_token := pg_catalog.encode(extensions.gen_random_bytes(16), 'hex');
  insert into private.party_room_members (room_code, member_token, slot, label, ready, last_seen, avatar_url, riot_name, bg_skin_id, discord_id)
  values (v_code, v_token, v_slot, v_label, false, pg_catalog.now(), v_avatar, v_riot, v_bg, v_discord_id);

  update private.party_rooms
    set expires_at = greatest(expires_at, pg_catalog.now() + interval '4 hours'),
        leader_token = case when v_was_leader then v_token else leader_token end
    where code = v_code;

  return private.party_snapshot(v_code, v_token) || pg_catalog.jsonb_build_object('memberToken', v_token);
end;
$$;

create or replace function private.party_poll(
  p_code text,
  p_token text,
  p_ready boolean default null,
  p_label text default null,
  p_avatar_url text default null,
  p_riot_name text default null,
  p_bg_skin_id integer default null,
  p_discord_id text default null,
  p_session_token text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code          text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_code, '')));
  v_token         text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_token, '')));
  v_clean_label   text;
  v_clean_ava     text;
  v_clean_riot    text;
  v_clean_bg      integer := case when p_bg_skin_id is not null and p_bg_skin_id >= 1000 and p_bg_skin_id <= 9999999 then p_bg_skin_id else null end;
  -- Ignore client-supplied p_discord_id completely; trust only server-verified rank session!
  v_verified_id   text := private.session_discord_id(p_session_token);
begin
  if v_code !~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$' or v_token !~ '^[0-9a-f]{32}$' then
    raise exception 'room_denied' using errcode = 'P0001';
  end if;

  perform private.party_housekeep(v_code);

  if p_label is not null then
    v_clean_label := private.party_clean_label(p_label, 'Gracz');
  end if;
  if p_avatar_url is not null then
    v_clean_ava := private.party_clean_avatar(p_avatar_url);
  end if;
  if p_riot_name is not null then
    v_clean_riot := nullif(private.party_clean_label(p_riot_name, ''), '');
  end if;

  update private.party_room_members
    set last_seen  = pg_catalog.now(),
        ready      = coalesce(p_ready, ready),
        label      = coalesce(v_clean_label, label),
        avatar_url = coalesce(v_clean_ava, avatar_url),
        riot_name  = coalesce(v_clean_riot, riot_name),
        bg_skin_id = coalesce(v_clean_bg, bg_skin_id),
        discord_id = v_verified_id
    where room_code = v_code and member_token = v_token;

  if not found then
    raise exception 'room_denied' using errcode = 'P0001';
  end if;

  update private.party_rooms
    set expires_at = greatest(expires_at, pg_catalog.now() + interval '4 hours')
    where code = v_code;

  return private.party_snapshot(v_code, v_token);
end;
$$;

create or replace function private.party_sync_lobby(
  p_lobby_hash text,
  p_label text,
  p_max_slots integer default 5,
  p_everyone_can_start boolean default false,
  p_avatar_url text default null,
  p_riot_name text default null,
  p_token text default null,
  p_bg_skin_id integer default null,
  p_discord_id text default null,
  p_session_token text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash       text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_lobby_hash, '')));
  v_token_in   text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_token, '')));
  v_room       private.party_rooms%ROWTYPE;
  v_code       text;
  v_token      text;
  v_slot       integer;
  v_slots      integer := greatest(2, least(5, coalesce(p_max_slots, 5)));
  v_label      text := private.party_clean_label(p_label, 'Gracz');
  v_avatar     text := private.party_clean_avatar(p_avatar_url);
  v_riot       text := nullif(private.party_clean_label(p_riot_name, ''), '');
  v_bg         integer := case when p_bg_skin_id is not null and p_bg_skin_id >= 1000 and p_bg_skin_id <= 9999999 then p_bg_skin_id else null end;
  -- Ignore client-supplied p_discord_id completely; trust only server-verified rank session!
  v_discord_id text := private.session_discord_id(p_session_token);
  v_norm_riot  text := private.party_norm_key(v_riot);
  v_norm_lbl   text := private.party_norm_key(v_label);
  v_was_leader boolean := false;
begin
  if v_hash !~ '^[0-9a-f]{16,32}$' then
    raise exception 'room_denied' using errcode = 'P0001';
  end if;

  perform private.party_housekeep(null);

  select * into v_room
  from private.party_rooms
  where lobby_hash = v_hash
  for update;

  if found then
    perform private.party_housekeep(v_room.code);
    select * into v_room
    from private.party_rooms
    where lobby_hash = v_hash
    for update;
  end if;

  if found then
    v_code := v_room.code;

    if v_token_in ~ '^[0-9a-f]{32}$' then
      update private.party_room_members
        set last_seen  = pg_catalog.now(),
            label      = v_label,
            avatar_url = coalesce(v_avatar, avatar_url),
            riot_name  = coalesce(v_riot, riot_name),
            bg_skin_id = coalesce(v_bg, bg_skin_id),
            discord_id = v_discord_id
        where room_code = v_code and member_token = v_token_in;

      if found then
        delete from private.party_room_members m
        where m.room_code = v_code
          and m.member_token <> v_token_in
          and (
            (v_discord_id is not null and m.discord_id = v_discord_id)
            or (
              m.discord_id is null
              and (
                (v_norm_riot <> '' and private.party_norm_key(m.riot_name) = v_norm_riot)
                or (v_norm_lbl <> '' and v_norm_lbl not in ('gracz', 'lider') and private.party_norm_key(m.label) = v_norm_lbl)
              )
            )
          );

        update private.party_rooms
          set expires_at = greatest(expires_at, pg_catalog.now() + interval '4 hours')
          where code = v_code;
        return private.party_snapshot(v_code, v_token_in) || pg_catalog.jsonb_build_object('memberToken', v_token_in);
      end if;
    end if;

    if v_room.locked then
      raise exception 'room_denied' using errcode = 'P0001';
    end if;

    select exists (
      select 1 from private.party_room_members m
      where m.room_code = v_code
        and m.member_token = v_room.leader_token
        and (
          (v_discord_id is not null and m.discord_id = v_discord_id)
          or (
            m.discord_id is null
            and (
              (v_norm_riot <> '' and private.party_norm_key(m.riot_name) = v_norm_riot)
              or (v_norm_lbl <> '' and v_norm_lbl not in ('gracz', 'lider') and private.party_norm_key(m.label) = v_norm_lbl)
            )
          )
        )
    ) into v_was_leader;

    delete from private.party_room_members m
    where m.room_code = v_code
      and (
        (v_discord_id is not null and m.discord_id = v_discord_id)
        or (
          m.discord_id is null
          and (
            (v_norm_riot <> '' and private.party_norm_key(m.riot_name) = v_norm_riot)
            or (v_norm_lbl <> '' and v_norm_lbl not in ('gracz', 'lider') and private.party_norm_key(m.label) = v_norm_lbl)
          )
        )
      );

    select s into v_slot
    from pg_catalog.generate_series(1, v_room.max_slots) as s
    where not exists (
      select 1 from private.party_room_members m
      where m.room_code = v_code and m.slot = s
    )
    order by s asc
    limit 1;

    if v_slot is null then
      raise exception 'room_denied' using errcode = 'P0001';
    end if;

    v_token := pg_catalog.encode(extensions.gen_random_bytes(16), 'hex');
    insert into private.party_room_members (room_code, member_token, slot, label, ready, last_seen, avatar_url, riot_name, bg_skin_id, discord_id)
    values (v_code, v_token, v_slot, v_label, true, pg_catalog.now(), v_avatar, v_riot, v_bg, v_discord_id);

    update private.party_rooms
      set expires_at = greatest(expires_at, pg_catalog.now() + interval '4 hours'),
          leader_token = case when v_was_leader then v_token else leader_token end
      where code = v_code;

    return private.party_snapshot(v_code, v_token) || pg_catalog.jsonb_build_object('memberToken', v_token);
  end if;

  v_code  := private.party_gen_code();
  v_token := pg_catalog.encode(extensions.gen_random_bytes(16), 'hex');

  insert into private.party_rooms (code, leader_token, max_slots, locked, everyone_can_start, lobby_hash)
  values (v_code, v_token, v_slots, false, coalesce(p_everyone_can_start, false), v_hash);

  insert into private.party_room_members (room_code, member_token, slot, label, ready, last_seen, avatar_url, riot_name, bg_skin_id, discord_id)
  values (v_code, v_token, 1, v_label, true, pg_catalog.now(), v_avatar, v_riot, v_bg, v_discord_id);

  return private.party_snapshot(v_code, v_token) || pg_catalog.jsonb_build_object('memberToken', v_token);
end;
$$;

-- Public wrappers (SECURITY INVOKER, SET search_path = '').
create or replace function public.party_create(
  p_label text,
  p_max_slots integer default 5,
  p_everyone_can_start boolean default false,
  p_avatar_url text default null,
  p_riot_name text default null,
  p_bg_skin_id integer default null,
  p_discord_id text default null,
  p_session_token text default null
) returns jsonb
language sql
set search_path = ''
as $$
  select private.party_create(p_label, p_max_slots, p_everyone_can_start, p_avatar_url, p_riot_name, p_bg_skin_id, p_discord_id, p_session_token);
$$;

create or replace function public.party_join(
  p_code text,
  p_label text,
  p_avatar_url text default null,
  p_riot_name text default null,
  p_bg_skin_id integer default null,
  p_discord_id text default null,
  p_session_token text default null
) returns jsonb
language sql
set search_path = ''
as $$
  select private.party_join(p_code, p_label, p_avatar_url, p_riot_name, p_bg_skin_id, p_discord_id, p_session_token);
$$;

create or replace function public.party_poll(
  p_code text,
  p_token text,
  p_ready boolean default null,
  p_label text default null,
  p_avatar_url text default null,
  p_riot_name text default null,
  p_bg_skin_id integer default null,
  p_discord_id text default null,
  p_session_token text default null
) returns jsonb
language sql
set search_path = ''
as $$
  select private.party_poll(p_code, p_token, p_ready, p_label, p_avatar_url, p_riot_name, p_bg_skin_id, p_discord_id, p_session_token);
$$;

create or replace function public.party_sync_lobby(
  p_lobby_hash text,
  p_label text,
  p_max_slots integer default 5,
  p_everyone_can_start boolean default false,
  p_avatar_url text default null,
  p_riot_name text default null,
  p_token text default null,
  p_bg_skin_id integer default null,
  p_discord_id text default null,
  p_session_token text default null
) returns jsonb
language sql
set search_path = ''
as $$
  select private.party_sync_lobby(p_lobby_hash, p_label, p_max_slots, p_everyone_can_start, p_avatar_url, p_riot_name, p_token, p_bg_skin_id, p_discord_id, p_session_token);
$$;

revoke all on function private.party_create(text, integer, boolean, text, text, integer, text, text) from public, anon, authenticated;
revoke all on function private.party_join(text, text, text, text, integer, text, text) from public, anon, authenticated;
revoke all on function private.party_poll(text, text, boolean, text, text, text, integer, text, text) from public, anon, authenticated;
revoke all on function private.party_sync_lobby(text, text, integer, boolean, text, text, text, integer, text, text) from public, anon, authenticated;

grant execute on function private.party_create(text, integer, boolean, text, text, integer, text, text) to anon, authenticated;
grant execute on function private.party_join(text, text, text, text, integer, text, text) to anon, authenticated;
grant execute on function private.party_poll(text, text, boolean, text, text, text, integer, text, text) to anon, authenticated;
grant execute on function private.party_sync_lobby(text, text, integer, boolean, text, text, text, integer, text, text) to anon, authenticated;

revoke all on function public.party_create(text, integer, boolean, text, text, integer, text, text) from public;
revoke all on function public.party_join(text, text, text, text, integer, text, text) from public;
revoke all on function public.party_poll(text, text, boolean, text, text, text, integer, text, text) from public;
revoke all on function public.party_sync_lobby(text, text, integer, boolean, text, text, text, integer, text, text) from public;

grant execute on function public.party_create(text, integer, boolean, text, text, integer, text, text) to anon, authenticated;
grant execute on function public.party_join(text, text, text, text, integer, text, text) to anon, authenticated;
grant execute on function public.party_poll(text, text, boolean, text, text, text, integer, text, text) to anon, authenticated;
grant execute on function public.party_sync_lobby(text, text, integer, boolean, text, text, text, integer, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
