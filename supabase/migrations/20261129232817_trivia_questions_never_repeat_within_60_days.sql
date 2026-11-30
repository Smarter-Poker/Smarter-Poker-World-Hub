-- ============================================================================
-- trivia_questions_never_repeat_within_60_days
-- ============================================================================
-- TIER:        2 (one selector function; no table, trigger or policy change)
-- AUTHOR:      Claude (owner direction 2026-11-29, Dan)
-- AFFECTS:     public.trivia_p3_candidates_v1(text,uuid[],uuid[],timestamptz)
-- IRREVERSIBLE: no (re-create the previous definition, md5 a2f05992044ebe0c8ba5bd0e177be342)
--
-- WHY:
--   Owner direction 2026-11-29: "QUESTIONS SHOULD NEVER REPEAT FOR AT LEAST 60 DAYS."
--   The selector marked a question the player saw inside the roster profile's exposure
--   window (60 days on every profile) as tier 2 but still offered it: the pass that fills
--   each category/difficulty cell orders by tier, so a cell short of unseen questions took a
--   repeat even when other cells had unseen ones. No repeat has been served in the last
--   60 days (every snapshot item is tier 0), but nothing prevented one.
--
-- HOW:
--   Both candidate queries now also require NOT (v_seen ? question_id): a question the
--   player (or any player in the same match) saw inside the window is never a candidate.
--   When a player has truly seen every eligible question for a mode inside the window,
--   trivia_build_roster_v1 already refuses with insufficient_eligible_pool, which the
--   session API reports as no_questions_available and the client now explains
--   (src/lib/trivia/noRepeatPolicy.mjs). Everything else is byte-for-byte the previous body.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $pre$
BEGIN
    IF md5(pg_catalog.pg_get_functiondef('public.trivia_p3_candidates_v1(text,uuid[],uuid[],timestamptz)'::regprocedure))
           IS DISTINCT FROM 'a2f05992044ebe0c8ba5bd0e177be342' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_p3_candidates_v1 changed since this migration was written';
    END IF;
END
$pre$;

CREATE OR REPLACE FUNCTION public.trivia_p3_candidates_v1(p_profile_id text, p_player_ids uuid[], p_exclude_canonical uuid[], p_as_of timestamp with time zone, OUT qids uuid[], OUT rids uuid[], OUT cats text[], OUT diffs text[], OUT tiers smallint[])
 RETURNS record
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
    v_p public.trivia_roster_profiles%ROWTYPE;
    v_seen jsonb;
    v_cool jsonb;
    v_excl jsonb;
    v_req_diff text := NULLIF(btrim(current_setting('trivia.p3_survival_difficulty', true)), '');
BEGIN
    SELECT * INTO v_p FROM public.trivia_roster_profiles r WHERE r.profile_id = p_profile_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'unknown_profile %', p_profile_id; END IF;
    qids := '{}'; rids := '{}'; cats := '{}'; diffs := '{}'; tiers := '{}';
    -- As before: a NULL inside the exclusion list excludes every candidate.
    IF array_position(coalesce(p_exclude_canonical, '{}'::uuid[]), NULL) IS NOT NULL THEN RETURN; END IF;
    SELECT coalesce(jsonb_object_agg(z.canon::text, true), '{}'::jsonb) INTO v_seen
      FROM (SELECT DISTINCT c.canonical_question_id AS canon
              FROM public.trivia_user_question_history h
              JOIN public.trivia_question_curation c ON c.question_id = h.question_id
             WHERE h.user_id = ANY (coalesce(p_player_ids, '{}'::uuid[]))
               AND h.seen_at <= p_as_of
               AND h.seen_at > p_as_of - make_interval(days => v_p.exposure_window_days)) z;
    SELECT coalesce(jsonb_object_agg(z.canon::text, true), '{}'::jsonb) INTO v_cool
      FROM (SELECT DISTINCT i.canonical_question_id AS canon
              FROM public.trivia_roster_snapshot_items i
              JOIN public.trivia_roster_snapshots rs ON rs.id = i.snapshot_id
             WHERE v_p.global_cooldown_days > 0
               AND rs.scope_kind IN ('daily','tournament_plan')
               AND rs.created_at <= p_as_of
               AND rs.created_at > p_as_of - make_interval(days => v_p.global_cooldown_days)) z;
    SELECT coalesce(jsonb_object_agg(z.id::text, true), '{}'::jsonb) INTO v_excl
      FROM (SELECT DISTINCT u.id FROM unnest(coalesce(p_exclude_canonical, '{}'::uuid[])) AS u(id)) z;

    -- Survival per-level difficulty slice (L1-2 easy, L3-5 medium, L6-10 hard).
    -- Falls back gracefully to the full mixed eligible pool if the requested
    -- difficulty slice has fewer than profile.question_count candidates.
    IF v_p.mode = 'survival' AND v_req_diff IN ('easy', 'medium', 'hard') THEN
        SELECT coalesce(array_agg(z.qid), '{}'), coalesce(array_agg(z.rid), '{}'), coalesce(array_agg(z.cat), '{}'),
               coalesce(array_agg(z.diff), '{}'), coalesce(array_agg(z.tr), '{}')
          INTO qids, rids, cats, diffs, tiers
          FROM (SELECT p.question_id AS qid, p.revision_id AS rid, p.category AS cat, p.difficulty AS diff,
                       (CASE WHEN v_seen ? p.question_id::text THEN 2 WHEN v_cool ? p.question_id::text THEN 1 ELSE 0 END)::smallint AS tr
                  FROM public.trivia_eligible_question_pool_v1 p
                 WHERE v_p.mode = ANY (p.modes)
                   AND p.category = ANY (v_p.categories)
                   AND p.difficulty = v_req_diff
                   AND (v_p.per_question_seconds IS NULL OR p.min_timer_seconds <= v_p.per_question_seconds)
                   AND NOT (v_excl ? p.question_id::text)
                   -- Owner direction 2026-11-29: never repeat a question inside the exposure window.
                   AND NOT (v_seen ? p.question_id::text)) z;
        IF coalesce(cardinality(qids), 0) >= v_p.question_count THEN
            RETURN;
        END IF;
        qids := '{}'; rids := '{}'; cats := '{}'; diffs := '{}'; tiers := '{}';
    END IF;

    SELECT coalesce(array_agg(z.qid), '{}'), coalesce(array_agg(z.rid), '{}'), coalesce(array_agg(z.cat), '{}'),
           coalesce(array_agg(z.diff), '{}'), coalesce(array_agg(z.tr), '{}')
      INTO qids, rids, cats, diffs, tiers
      FROM (SELECT p.question_id AS qid, p.revision_id AS rid, p.category AS cat, p.difficulty AS diff,
                   (CASE WHEN v_seen ? p.question_id::text THEN 2 WHEN v_cool ? p.question_id::text THEN 1 ELSE 0 END)::smallint AS tr
              FROM public.trivia_eligible_question_pool_v1 p
             WHERE v_p.mode = ANY (p.modes)
               AND p.category = ANY (v_p.categories)
               AND (v_p.per_question_seconds IS NULL OR p.min_timer_seconds <= v_p.per_question_seconds)
               AND NOT (v_excl ? p.question_id::text)
               -- Owner direction 2026-11-29: never repeat a question inside the exposure window.
               AND NOT (v_seen ? p.question_id::text)) z;
END $function$;

DO $post$
DECLARE v_def text := pg_catalog.pg_get_functiondef('public.trivia_p3_candidates_v1(text,uuid[],uuid[],timestamptz)'::regprocedure);
BEGIN
    IF (SELECT count(*) FROM regexp_matches(v_def, 'AND NOT \(v_seen \? p\.question_id::text\)\) z;', 'g')) <> 2 THEN
        RAISE EXCEPTION 'post-flight failed: the no-repeat clause is not in both candidate queries';
    END IF;
END
$post$;

COMMIT;
