-- ChaosHub ARAM: Mayhem — Zero-PII Opt-In Community Stats Schema (Supabase Postgres)
-- Stores ONLY aggregated counters per patch (no IP, no Riot ID, no PUUID, no device ID).

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO postgres, anon;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stats_aggregator') THEN
    CREATE ROLE stats_aggregator NOLOGIN NOINHERIT;
  END IF;
END
$$;

GRANT stats_aggregator TO postgres;
GRANT USAGE ON SCHEMA public TO stats_aggregator;
GRANT USAGE, CREATE ON SCHEMA private TO stats_aggregator;

CREATE TABLE IF NOT EXISTS public.augment_stats (
  patch       text        NOT NULL,
  augment_id  text        NOT NULL,
  picks       bigint      NOT NULL DEFAULT 0,
  wins        bigint      NOT NULL DEFAULT 0,
  updated_at  timestamptz NOT NULL DEFAULT pg_catalog.now(),
  PRIMARY KEY (patch, augment_id),
  CONSTRAINT augment_stats_patch_chk
    CHECK (patch ~ '^\d+\.\d+$' AND char_length(patch) <= 16),
  CONSTRAINT augment_stats_id_chk
    CHECK (augment_id ~ '^[a-z0-9_]{2,48}$'),
  CONSTRAINT augment_stats_counts_chk
    CHECK (picks >= 0 AND wins >= 0 AND wins <= picks)
);

CREATE TABLE IF NOT EXISTS public.champion_stats (
  patch        text        NOT NULL,
  champion_id  text        NOT NULL,
  games        bigint      NOT NULL DEFAULT 0,
  wins         bigint      NOT NULL DEFAULT 0,
  sum_k        bigint      NOT NULL DEFAULT 0,
  sum_d        bigint      NOT NULL DEFAULT 0,
  sum_a        bigint      NOT NULL DEFAULT 0,
  updated_at   timestamptz NOT NULL DEFAULT pg_catalog.now(),
  PRIMARY KEY (patch, champion_id),
  CONSTRAINT champion_stats_patch_chk
    CHECK (patch ~ '^\d+\.\d+$' AND char_length(patch) <= 16),
  CONSTRAINT champion_stats_id_chk
    CHECK (champion_id ~ '^[A-Za-z0-9_]{1,32}$'),
  CONSTRAINT champion_stats_counts_chk
    CHECK (
      games >= 0 AND wins >= 0 AND wins <= games
      AND sum_k >= 0 AND sum_d >= 0 AND sum_a >= 0
    )
);

CREATE TABLE IF NOT EXISTS public.item_stats (
  patch       text        NOT NULL,
  item_id     integer     NOT NULL,
  picks       bigint      NOT NULL DEFAULT 0,
  wins        bigint      NOT NULL DEFAULT 0,
  updated_at  timestamptz NOT NULL DEFAULT pg_catalog.now(),
  PRIMARY KEY (patch, item_id),
  CONSTRAINT item_stats_patch_chk
    CHECK (patch ~ '^\d+\.\d+$' AND char_length(patch) <= 16),
  CONSTRAINT item_stats_id_chk
    CHECK (item_id BETWEEN 1000 AND 999999),
  CONSTRAINT item_stats_counts_chk
    CHECK (picks >= 0 AND wins >= 0 AND wins <= picks)
);

ALTER TABLE public.augment_stats  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.champion_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.item_stats     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.augment_stats  FORCE ROW LEVEL SECURITY;
ALTER TABLE public.champion_stats FORCE ROW LEVEL SECURITY;
ALTER TABLE public.item_stats     FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.augment_stats  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.champion_stats FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.item_stats     FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.augment_stats  TO anon, authenticated;
GRANT SELECT ON TABLE public.champion_stats TO anon, authenticated;
GRANT SELECT ON TABLE public.item_stats     TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE
  ON TABLE public.augment_stats, public.champion_stats, public.item_stats
  TO stats_aggregator;

CREATE POLICY augment_stats_select ON public.augment_stats FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY champion_stats_select ON public.champion_stats FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY item_stats_select ON public.item_stats FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY augment_stats_writer_select ON public.augment_stats FOR SELECT TO stats_aggregator USING (true);
CREATE POLICY augment_stats_writer_insert ON public.augment_stats FOR INSERT TO stats_aggregator WITH CHECK (true);
CREATE POLICY augment_stats_writer_update ON public.augment_stats FOR UPDATE TO stats_aggregator USING (true) WITH CHECK (true);
CREATE POLICY champion_stats_writer_select ON public.champion_stats FOR SELECT TO stats_aggregator USING (true);
CREATE POLICY champion_stats_writer_insert ON public.champion_stats FOR INSERT TO stats_aggregator WITH CHECK (true);
CREATE POLICY champion_stats_writer_update ON public.champion_stats FOR UPDATE TO stats_aggregator USING (true) WITH CHECK (true);
CREATE POLICY item_stats_writer_select ON public.item_stats FOR SELECT TO stats_aggregator USING (true);
CREATE POLICY item_stats_writer_insert ON public.item_stats FOR INSERT TO stats_aggregator WITH CHECK (true);
CREATE POLICY item_stats_writer_update ON public.item_stats FOR UPDATE TO stats_aggregator USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION private.submit_match_stats(
  p_patch text, p_champion_id text, p_win boolean,
  p_kills integer, p_deaths integer, p_assists integer,
  p_items integer[], p_augments text[]
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_win bigint;
BEGIN
  IF p_patch IS NULL OR p_patch !~ '^\d+\.\d+$' OR char_length(p_patch) > 16
     OR p_champion_id IS NULL OR p_champion_id !~ '^[A-Za-z0-9_]{1,32}$'
     OR p_win IS NULL
     OR p_kills IS NULL OR p_kills < 0 OR p_kills > 80
     OR p_deaths IS NULL OR p_deaths < 0 OR p_deaths > 80
     OR p_assists IS NULL OR p_assists < 0 OR p_assists > 80
     OR p_items IS NULL OR cardinality(p_items) > 6
     OR p_augments IS NULL OR cardinality(p_augments) > 6
  THEN
    RAISE EXCEPTION 'invalid_submission' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_catalog.unnest(p_items) AS i
    GROUP BY i
    HAVING count(*) > 1 OR bool_or(i IS NULL OR i < 1000 OR i > 999999)
  ) THEN
    RAISE EXCEPTION 'invalid_submission' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_catalog.unnest(p_augments) AS a
    GROUP BY a
    HAVING count(*) > 1 OR bool_or(a IS NULL OR a !~ '^[a-z0-9_]{2,48}$')
  ) THEN
    RAISE EXCEPTION 'invalid_submission' USING ERRCODE = '22023';
  END IF;

  v_win := CASE WHEN p_win THEN 1 ELSE 0 END;

  INSERT INTO public.champion_stats (patch, champion_id, games, wins, sum_k, sum_d, sum_a, updated_at)
  VALUES (p_patch, p_champion_id, 1, v_win, p_kills, p_deaths, p_assists, pg_catalog.now())
  ON CONFLICT (patch, champion_id) DO UPDATE SET
    games = public.champion_stats.games + 1,
    wins = public.champion_stats.wins + EXCLUDED.wins,
    sum_k = public.champion_stats.sum_k + EXCLUDED.sum_k,
    sum_d = public.champion_stats.sum_d + EXCLUDED.sum_d,
    sum_a = public.champion_stats.sum_a + EXCLUDED.sum_a,
    updated_at = pg_catalog.now();

  INSERT INTO public.item_stats (patch, item_id, picks, wins, updated_at)
  SELECT p_patch, i, 1, v_win, pg_catalog.now()
  FROM pg_catalog.unnest(p_items) AS i
  ON CONFLICT (patch, item_id) DO UPDATE SET
    picks = public.item_stats.picks + 1,
    wins = public.item_stats.wins + EXCLUDED.wins,
    updated_at = pg_catalog.now();

  INSERT INTO public.augment_stats (patch, augment_id, picks, wins, updated_at)
  SELECT p_patch, a, 1, v_win, pg_catalog.now()
  FROM pg_catalog.unnest(p_augments) AS a
  ON CONFLICT (patch, augment_id) DO UPDATE SET
    picks = public.augment_stats.picks + 1,
    wins = public.augment_stats.wins + EXCLUDED.wins,
    updated_at = pg_catalog.now();
END;
$$;

ALTER FUNCTION private.submit_match_stats(text, text, boolean, integer, integer, integer, integer[], text[]) OWNER TO stats_aggregator;
REVOKE ALL ON FUNCTION private.submit_match_stats(text, text, boolean, integer, integer, integer, integer[], text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.submit_match_stats(text, text, boolean, integer, integer, integer, integer[], text[]) TO anon;

CREATE OR REPLACE FUNCTION public.submit_match_stats(
  p_patch text, p_champion_id text, p_win boolean,
  p_kills integer, p_deaths integer, p_assists integer,
  p_items integer[], p_augments text[]
) RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.submit_match_stats(
    p_patch, p_champion_id, p_win, p_kills, p_deaths, p_assists, p_items, p_augments
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_match_stats(text, text, boolean, integer, integer, integer, integer[], text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_match_stats(text, text, boolean, integer, integer, integer, integer[], text[]) TO anon;

NOTIFY pgrst, 'reload schema';
