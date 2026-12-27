-- 20261225204613_magazine_reader_events.sql (installed 2026-12-25 2:46 PM Chicago)
-- TIER:        2
-- AUTHOR:      Claude (magazine thread)
-- AFFECTS:     new table public.magazine_reader_events, new function public.fn_magazine_reader_counts
-- IRREVERSIBLE: no
--
-- WHY:
--   Readers' Favorites ranks the New On Smarter.Poker features by reader
--   clicks over reader views. Every count came from PostHog, but the site's
--   client analytics key (NEXT_PUBLIC_POSTHOG_KEY) is not set on hub-vanguard,
--   so no magazine event was ever sent and the ranking has always seen zero
--   views. The magazine now records its own anonymous counts here.
--
-- HOW:
--   - One row per (Central day, event, tab session, issue, page, feature):
--     dedupe_key is unique, so a reader repeating the same action is one row.
--   - No account, address or device data: session_key is a random per-tab id.
--   - RLS on with no policies: only the service role (the API route) writes
--     and reads.
--   - fn_magazine_reader_counts returns the same rows the PostHog query did:
--     (event, day, feature_id, distinct sessions).

BEGIN;

DO $$
BEGIN
    IF to_regclass('public.magazine_reader_events') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: public.magazine_reader_events already exists';
    END IF;
END $$;

CREATE TABLE public.magazine_reader_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    day date NOT NULL,
    event text NOT NULL CHECK (event IN ('magazine_page_view', 'magazine_feature_click', 'magazine_live_view')),
    session_key text NOT NULL CHECK (session_key ~ '^[A-Za-z0-9_-]{16,64}$'),
    issue text NOT NULL DEFAULT '' CHECK (length(issue) <= 20),
    page_number integer CHECK (page_number IS NULL OR page_number BETWEEN 1 AND 400),
    kind text NOT NULL DEFAULT '' CHECK (length(kind) <= 40),
    view text NOT NULL DEFAULT '' CHECK (view IN ('', 'reader', 'flipbook')),
    feature_id text NOT NULL DEFAULT '' CHECK (length(feature_id) <= 80),
    medium text NOT NULL DEFAULT '' CHECK (length(medium) <= 40),
    dedupe_key text NOT NULL UNIQUE CHECK (length(dedupe_key) = 64),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX magazine_reader_events_day_event_idx ON public.magazine_reader_events (day, event);

COMMENT ON TABLE public.magazine_reader_events IS
    'Anonymous magazine reader counts (page views, Live Edition views, feature clicks) for Readers'' Favorites. No account or device data. Written only by /api/news/magazine-event.';

ALTER TABLE public.magazine_reader_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.magazine_reader_events FROM anon, authenticated;

CREATE FUNCTION public.fn_magazine_reader_counts(p_from date, p_to date)
RETURNS TABLE (event text, day text, feature_id text, sessions bigint)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, extensions
AS $fn$
    SELECT e.event, e.day::text, e.feature_id, count(DISTINCT e.session_key)
    FROM public.magazine_reader_events e
    WHERE e.day >= p_from AND e.day < p_to AND p_to - p_from <= 31
    GROUP BY e.event, e.day, e.feature_id
    LIMIT 10000
$fn$;

REVOKE ALL ON FUNCTION public.fn_magazine_reader_counts(date, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_magazine_reader_counts(date, date) TO service_role;

DO $$
BEGIN
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.magazine_reader_events'::regclass) THEN
        RAISE EXCEPTION 'post-apply assertion failed: RLS is off on magazine_reader_events';
    END IF;
    IF has_table_privilege('anon', 'public.magazine_reader_events', 'SELECT')
        OR has_table_privilege('authenticated', 'public.magazine_reader_events', 'INSERT') THEN
        RAISE EXCEPTION 'post-apply assertion failed: magazine_reader_events is open to the browser roles';
    END IF;
    IF has_function_privilege('anon', 'public.fn_magazine_reader_counts(date, date)', 'EXECUTE') THEN
        RAISE EXCEPTION 'post-apply assertion failed: fn_magazine_reader_counts is open to anon';
    END IF;
END $$;

COMMIT;
