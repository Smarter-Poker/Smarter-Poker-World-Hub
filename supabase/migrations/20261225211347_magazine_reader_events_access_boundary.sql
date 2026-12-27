-- 20261225211347_magazine_reader_events_access_boundary.sql (installed 2026-12-25 3:13 PM Chicago)
-- TIER:        2
-- AUTHOR:      Claude (magazine thread)
-- AFFECTS:     grants on public.magazine_reader_events
-- IRREVERSIBLE: no
--
-- WHY:
--   20261225204613 created the table and revoked the browser roles, but left
--   the service role with Supabase's default grants (UPDATE, TRUNCATE and the
--   rest). New public tables declare their whole access boundary
--   (scripts/ci/check-explicit-table-access.mjs).
--
-- HOW:
--   Revoke everything from every role, then give the service role only what
--   the counting route (INSERT) and the daily refresh (SELECT, DELETE) use.
--   Proven live as the service role before recording: an INSERT ... ON
--   CONFLICT DO NOTHING and fn_magazine_reader_counts both work, in a
--   transaction that was rolled back.

BEGIN;

REVOKE ALL ON public.magazine_reader_events FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, DELETE ON public.magazine_reader_events TO service_role;

DO $$
BEGIN
    IF has_table_privilege('service_role', 'public.magazine_reader_events', 'UPDATE')
        OR has_table_privilege('service_role', 'public.magazine_reader_events', 'TRUNCATE') THEN
        RAISE EXCEPTION 'post-apply assertion failed: service_role holds more than SELECT, INSERT, DELETE';
    END IF;
    IF NOT (has_table_privilege('service_role', 'public.magazine_reader_events', 'INSERT')
        AND has_table_privilege('service_role', 'public.magazine_reader_events', 'SELECT')
        AND has_table_privilege('service_role', 'public.magazine_reader_events', 'DELETE')) THEN
        RAISE EXCEPTION 'post-apply assertion failed: service_role cannot count, read or prune';
    END IF;
    IF has_table_privilege('anon', 'public.magazine_reader_events', 'SELECT')
        OR has_table_privilege('authenticated', 'public.magazine_reader_events', 'INSERT') THEN
        RAISE EXCEPTION 'post-apply assertion failed: magazine_reader_events is open to the browser roles';
    END IF;
END $$;

COMMIT;
