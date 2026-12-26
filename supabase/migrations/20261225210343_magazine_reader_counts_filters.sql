-- 20261225210343_magazine_reader_counts_filters.sql (installed 2026-12-25 3:03 PM Chicago)
-- TIER:        1
-- AUTHOR:      Claude (magazine thread)
-- AFFECTS:     function public.fn_magazine_reader_counts (same signature)
-- IRREVERSIBLE: no
--
-- WHY:
--   fn_magazine_reader_counts must count exactly what the PostHog query in
--   readerFavorites.mjs counted, or the ranking would shift when the source
--   moved: clicks only from the Live Edition and an issue's web edition (the
--   newsstand strip only shows the leader, so counting it lets the leader
--   feed itself), views only from New On Smarter.Poker pages and the Live
--   Edition.
--
-- HOW:
--   CREATE OR REPLACE with the same signature and the three filters.

BEGIN;

CREATE OR REPLACE FUNCTION public.fn_magazine_reader_counts(p_from date, p_to date)
RETURNS TABLE (event text, day text, feature_id text, sessions bigint)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, extensions
AS $fn$
    SELECT e.event, e.day::text, e.feature_id, count(DISTINCT e.session_key)
    FROM public.magazine_reader_events e
    WHERE e.day >= p_from AND e.day < p_to AND p_to - p_from <= 32
      AND (
        (e.event = 'magazine_feature_click' AND e.medium IN ('live_edition', 'issue_edition') AND e.feature_id <> '')
        OR (e.event = 'magazine_page_view' AND e.kind = 'new_on_smarter_poker')
        OR e.event = 'magazine_live_view'
      )
    GROUP BY e.event, e.day, e.feature_id
    LIMIT 10000
$fn$;

REVOKE ALL ON FUNCTION public.fn_magazine_reader_counts(date, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_magazine_reader_counts(date, date) TO service_role;

DO $$
BEGIN
    IF has_function_privilege('anon', 'public.fn_magazine_reader_counts(date, date)', 'EXECUTE') THEN
        RAISE EXCEPTION 'post-apply assertion failed: fn_magazine_reader_counts is open to anon';
    END IF;
    IF position('new_on_smarter_poker' IN pg_get_functiondef('public.fn_magazine_reader_counts(date, date)'::regprocedure)) = 0 THEN
        RAISE EXCEPTION 'post-apply assertion failed: fn_magazine_reader_counts lost its filters';
    END IF;
END $$;

COMMIT;
