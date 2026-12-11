-- ============================================================================
-- trivia_nightly_horse_field_matches_real_players
-- ============================================================================
-- TIER:        3
-- AUTHOR:      Claude (owner direction 2026-12-06, Dan: "fully build, fix and
--              enhance all of these" - item 1, a fair Round 1)
-- AFFECTS:     public.trivia_tournament_horse_personas.accuracy (every row),
--              public.trivia_tournament_ensure_horse_personas() (new horses get the new levels)
-- VERSION:     persona_version stays 'tournament-horse-persona/1': it names the
--              derivation (the keyed band, offset and speed), which is unchanged.
--              Only the four band levels move; this file is their record.
-- IRREVERSIBLE: no. Every horse keeps its band and its own offset from the band
--              level, so the old levels are recomputable exactly (see FORWARD ROLLBACK).
--
-- WHY (read from production 2026-12-06 20:40 UTC):
--   Since the Nightly reached 100 Diamonds, 7 real-player entries were made and
--   6 ended in Round 1. Nightly horses answered 54.2% right in Round 1
--   (2,041 seats); real players answered 42.0% (5 seats, 50 answers). Across
--   all Trivia in the last 30 days real players answered 31.1% right (578
--   answers), horses 58.3%. The horse field is drawn rookie 30% / club 40% /
--   sharp 22% / elite 8% at persona levels 0.48 / 0.60 / 0.71 / 0.82, a field
--   average of 0.61: even the weakest band beat the average real player, so a
--   first-time player almost always met a stronger opponent in Round 1.
--
-- WHAT:
--   Band levels become 0.34 / 0.42 / 0.52 / 0.64, a field average of 0.433,
--   level with real Nightly players. Every horse keeps its band, its response
--   speed and its own +/-0.04 offset, so the field keeps its spread and elite
--   horses still make the late rounds hard. The per-difficulty adjustment in
--   each night's rules (easy +0.10, hard -0.12, expert -0.18) still applies.
--
-- HORSES ARE PLAYERS (CLAUDE.md 10.5): this sets how well horses answer, the
--   "input device" a horse has instead of a browser. Every rule, timer, prize,
--   refund and count stays identical for horses and humans, the same field
--   faces every entrant, and nothing pairs a human with a weaker opponent.
--
-- TONIGHT: trivia_tournament_prepare_horse_seat reads the persona when a horse
--   seat opens, so tonight's 8 PM CT Nightly plays at the new levels. Nothing
--   already played, settled or committed changes.
--
-- FORWARD ROLLBACK: UPDATE ... SET accuracy = accuracy - new_level + old_level
--   with the level table below, then restore the ensure function from
--   20261001200000.
-- ============================================================================

DO $preflight$
DECLARE v_bad integer;
BEGIN
    SELECT count(*) INTO v_bad FROM public.trivia_tournament_horse_personas p
     WHERE abs(p.accuracy - CASE p.skill_band WHEN 'rookie' THEN 0.48 WHEN 'club' THEN 0.60
                                              WHEN 'sharp' THEN 0.71 ELSE 0.82 END) > 0.0405;
    IF v_bad <> 0 THEN
        RAISE EXCEPTION 'pre-flight failed: % personas are outside the old level (already moved?) +/- 0.04', v_bad;
    END IF;
END
$preflight$;

UPDATE public.trivia_tournament_horse_personas AS p
   SET accuracy = round(p.accuracy - v.old_level + v.new_level, 3)
  FROM (VALUES ('rookie', 0.48, 0.34), ('club', 0.60, 0.42),
               ('sharp', 0.71, 0.52), ('elite', 0.82, 0.64)) AS v(band, old_level, new_level)
 WHERE p.skill_band = v.band AND p.persona_version = 'tournament-horse-persona/1';

-- New horses: same deterministic band, offset and speed (same key), new levels.
CREATE OR REPLACE FUNCTION public.trivia_tournament_ensure_horse_personas()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_key bytea := convert_to('tournament-horse-persona/1', 'UTF8');
    v_n integer;
BEGIN
    INSERT INTO public.trivia_tournament_horse_personas
        (horse_id, skill_band, accuracy, median_response_ms, persona_version)
    SELECT p.id, b.band,
           round((b.base_acc + (public.trivia_tournament_keyed_unit(v_key, 'acc:' || p.id::text) - 0.5) * 0.08)::numeric, 3),
           (b.base_ms + round((public.trivia_tournament_keyed_unit(v_key, 'ms:' || p.id::text) - 0.5) * 2000))::integer,
           'tournament-horse-persona/1'
      FROM public.profiles AS p
      CROSS JOIN LATERAL (SELECT public.trivia_tournament_keyed_unit(v_key, 'band:' || p.id::text) AS u) AS x
      CROSS JOIN LATERAL (SELECT
            CASE WHEN x.u < 0.30 THEN 'rookie' WHEN x.u < 0.70 THEN 'club' WHEN x.u < 0.92 THEN 'sharp' ELSE 'elite' END AS band,
            -- Band levels set 2026-12-06: field average 0.433, level with real Nightly players
            CASE WHEN x.u < 0.30 THEN 0.34 WHEN x.u < 0.70 THEN 0.42 WHEN x.u < 0.92 THEN 0.52 ELSE 0.64 END AS base_acc,
            CASE WHEN x.u < 0.30 THEN 11000 WHEN x.u < 0.70 THEN 9000 WHEN x.u < 0.92 THEN 7500 ELSE 6000 END AS base_ms) AS b
     WHERE p.is_horse IS TRUE
       AND NOT EXISTS (SELECT 1 FROM public.trivia_tournament_horse_personas hp WHERE hp.horse_id = p.id)
    ON CONFLICT (horse_id) DO NOTHING;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RETURN v_n;
END;
$$;

REVOKE ALL ON FUNCTION public.trivia_tournament_ensure_horse_personas() FROM PUBLIC, anon, authenticated;

DO $assert$
DECLARE v_total integer; v_field numeric;
BEGIN
    SELECT count(*) INTO v_total FROM public.trivia_tournament_horse_personas;
    IF v_total <> 1062 THEN
        RAISE EXCEPTION 'assert failed: % personas (expected 1062)', v_total;
    END IF;
    IF EXISTS (SELECT 1 FROM public.trivia_tournament_horse_personas p
                WHERE abs(p.accuracy - CASE p.skill_band WHEN 'rookie' THEN 0.34 WHEN 'club' THEN 0.42
                                                         WHEN 'sharp' THEN 0.52 ELSE 0.64 END) > 0.0405) THEN
        RAISE EXCEPTION 'assert failed: a persona is outside its new level +/- 0.04';
    END IF;
    SELECT 0.30 * avg(accuracy) FILTER (WHERE skill_band = 'rookie')
         + 0.40 * avg(accuracy) FILTER (WHERE skill_band = 'club')
         + 0.22 * avg(accuracy) FILTER (WHERE skill_band = 'sharp')
         + 0.08 * avg(accuracy) FILTER (WHERE skill_band = 'elite')
      INTO v_field FROM public.trivia_tournament_horse_personas;
    IF v_field NOT BETWEEN 0.42 AND 0.45 THEN
        RAISE EXCEPTION 'assert failed: Nightly field average % is outside 0.42-0.45', v_field;
    END IF;
END
$assert$;
