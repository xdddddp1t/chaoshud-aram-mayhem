-- Baseline snapshot of pre-hardening party_* RPCs captured from live DB (fucvcmjnzeytesuhbsqy)
-- before applying 20261229000002_ranks_and_party_hardening.sql.

CREATE OR REPLACE FUNCTION private.party_clean_avatar(p_raw text)
 RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path TO ''
AS $function$
DECLARE
  v_clean text;
BEGIN
  v_clean := pg_catalog.btrim(coalesce(p_raw, ''));
  IF v_clean = '' OR pg_catalog.length(v_clean) > 256 THEN
    RETURN NULL;
  END IF;
  IF v_clean ~* '^https://(cdn\.discordapp\.com|ddragon\.leagueoflegends\.com)/[A-Za-z0-9._/%?=&-]+$' THEN
    RETURN v_clean;
  END IF;
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION private.party_clean_discord_id(p_raw text)
 RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path TO ''
AS $function$
DECLARE
  v_clean text;
BEGIN
  v_clean := pg_catalog.btrim(coalesce(p_raw, ''));
  IF v_clean ~ '^[0-9]{15,22}$' THEN
    RETURN v_clean;
  END IF;
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION private.party_clean_label(p_raw text, p_fallback text)
 RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path TO ''
AS $function$
DECLARE
  v_clean text;
BEGIN
  v_clean := pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(p_raw, ''), '[^A-Za-z0-9 ._-]', '', 'g'));
  v_clean := pg_catalog.left(v_clean, 16);
  IF v_clean = '' THEN
    RETURN p_fallback;
  END IF;
  RETURN v_clean;
END;
$function$;

CREATE OR REPLACE FUNCTION private.party_norm_key(p_raw text)
 RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO ''
AS $function$
  SELECT pg_catalog.lower(pg_catalog.regexp_replace(coalesce(p_raw, ''), '[^A-Za-z0-9]', '', 'g'));
$function$;

CREATE OR REPLACE FUNCTION private.party_gen_code()
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
  v_alpha constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea;
  v_code  text;
  v_i     integer;
  v_try   integer;
BEGIN
  FOR v_try IN 1..12 LOOP
    v_bytes := extensions.gen_random_bytes(6);
    v_code := '';
    FOR v_i IN 0..5 LOOP
      v_code := v_code || pg_catalog.substr(v_alpha, (pg_catalog.get_byte(v_bytes, v_i) % 32) + 1, 1);
    END LOOP;
    IF NOT EXISTS (SELECT 1 FROM private.party_rooms WHERE code = v_code) THEN
      RETURN v_code;
    END IF;
  END LOOP;
  RAISE EXCEPTION 'room_create_failed';
END;
$function$;

CREATE OR REPLACE FUNCTION private.party_housekeep(p_code text DEFAULT NULL::text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
  v_new_leader text;
  v_leader_alive boolean;
BEGIN
  DELETE FROM private.party_rooms WHERE expires_at < pg_catalog.now();

  IF p_code IS NOT NULL THEN
    DELETE FROM private.party_room_members
      WHERE room_code = p_code
        AND last_seen < pg_catalog.now() - interval '5 minutes';

    IF EXISTS (SELECT 1 FROM private.party_rooms WHERE code = p_code) THEN
      SELECT EXISTS (
        SELECT 1
        FROM private.party_room_members m
        JOIN private.party_rooms r ON r.code = m.room_code
        WHERE r.code = p_code AND m.member_token = r.leader_token
      ) INTO v_leader_alive;

      IF NOT v_leader_alive THEN
        SELECT m.member_token INTO v_new_leader
        FROM private.party_room_members m
        WHERE m.room_code = p_code
        ORDER BY m.slot ASC
        LIMIT 1;

        IF v_new_leader IS NULL THEN
          DELETE FROM private.party_rooms WHERE code = p_code;
        ELSE
          UPDATE private.party_rooms
            SET leader_token = v_new_leader
            WHERE code = p_code;
        END IF;
      END IF;
    END IF;
  END IF;
END;
$function$;

-- Note: pre-hardening party_create / party_join / party_poll / party_sync_lobby accepted
-- unverified p_discord_id and party_snapshot computed isDev directly from m.discord_id.
-- Superseded completely by 20261229000002_ranks_and_party_hardening.sql.
