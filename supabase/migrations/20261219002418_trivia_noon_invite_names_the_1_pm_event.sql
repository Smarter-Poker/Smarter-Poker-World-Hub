-- =============================================================================
-- trivia_noon_invite_names_the_1_pm_event.sql
-- =============================================================================
-- TIER:        2 (one function body; no table DDL, no data change)
-- AUTHOR:      Claude (Trivia lane)
-- AFFECTS:     public.trivia_dispatch_nightly_invites_v1(timestamptz)
-- IRREVERSIBLE: no (rollback at the end)
--
-- WHY (ledger 200): the noon and 7:30 PM invites were written when the Nightly
--   was the only event. The 1 PM event that started on 2026-12-03 was never
--   mentioned in any of them, although noon is one hour before it.
--
-- WHAT: the noon invite ends with "Also Today At 1 PM CT." while today's 1 PM
--   event is open for entry. Same recipients, same opt-outs, same two pushes a
--   day: nobody receives a message they did not receive before.
-- =============================================================================
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $pre$
BEGIN
    IF md5(pg_get_functiondef('public.trivia_dispatch_nightly_invites_v1(timestamptz)'::regprocedure))
       IS DISTINCT FROM '380e5f79f3720f18165076e29820cad3' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_dispatch_nightly_invites_v1 changed since it was read';
    END IF;
END
$pre$;

DO $mig$
DECLARE
    d text := pg_get_functiondef('public.trivia_dispatch_nightly_invites_v1(timestamptz)'::regprocedure);
    c_decl constant text := E'    v_tag text;\n';
    c_tag constant text := E'    v_tag := ''trivia_nightly_invite:'' || v_kind || '':'' || t.id::text;\n';
    c_body constant text := E'                   ELSE format(''Projected Prize Pool %s Diamonds. Tap To Enter.'', v_pool_text) END, 500),\n';
    a text;
BEGIN
    FOREACH a IN ARRAY ARRAY[c_decl, c_tag, c_body] LOOP
        IF (length(d) - length(replace(d, a, ''))) / length(a) <> 1 THEN
            RAISE EXCEPTION 'anchor not found exactly once: %', a;
        END IF;
    END LOOP;
    d := replace(d, c_decl, c_decl || E'    v_also text := '''';\n');
    d := replace(d, c_tag, c_tag
        || E'    -- Noon is an hour before the 1 PM event (ledger 200).\n'
        || E'    IF v_kind = ''noon'' AND EXISTS (\n'
        || E'        SELECT 1 FROM public.trivia_tournaments m\n'
        || E'         WHERE m.schedule_kind = ''public_nightly'' AND m.scheduled_local_date = v_local::date\n'
        || E'           AND m.scheduled_local_time = time ''13:00'' AND m.lifecycle_state IN (''scheduled'', ''registration'')\n'
        || E'           AND v_now >= m.registration_opens_at AND v_now < m.registration_closes_at) THEN\n'
        || E'        v_also := '' Also Today At 1 PM CT.'';\n'
        || E'    END IF;\n');
    d := replace(d, c_body, replace(c_body, ' END, 500)', ' END || v_also, 500)'));
    EXECUTE d;
END
$mig$;

-- Outside the invite windows it still sends nothing.
DO $post$
DECLARE r jsonb := public.trivia_dispatch_nightly_invites_v1(((now() AT TIME ZONE 'America/Chicago')::date + time '10:00') AT TIME ZONE 'America/Chicago');
BEGIN
    IF r ->> 'skipped_reason' IS DISTINCT FROM 'outside_invite_window' THEN
        RAISE EXCEPTION 'post-check failed: %', r;
    END IF;
END
$post$;
COMMIT;

-- ROLLBACK: reinstall the body of 20261201190642 as a new migration.
