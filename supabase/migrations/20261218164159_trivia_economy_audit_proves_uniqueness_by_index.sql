-- =============================================================================
-- trivia_economy_audit_proves_uniqueness_by_index.sql
-- =============================================================================
-- TIER:        2 (one function body; no table DDL, no data change)
-- AUTHOR:      Claude (Trivia lane)
-- AFFECTS:     public.run_trivia_economy_audit_v1()
-- IRREVERSIBLE: no (rollback at the end)
--
-- WHY (ledger 193): the daily Trivia economy audit has not completed since
--   2026-12-11. Its last check grouped 30 days of diamond_transactions
--   (175,541 rows, 65,638 pages, 15.7 s measured on production) to look for a
--   repeated (user_id, reference_id). It runs as service_role, whose limit is
--   8 s, so once the platform's diamond volume grew past that the whole audit
--   was cancelled every morning and no check in it was recorded.
--   The scan could never find anything: diamond_transactions has valid unique
--   indexes on (reference_id) and on (user_id, reference_id) where the
--   reference is present, so the database refuses a duplicate when it is
--   written.
--
-- HOW: the check asks whether such a unique index is in place and valid. While
--   it is, duplicates are impossible and the count is 0. If it is ever dropped
--   or invalid, the audit falls back to the scan. Every other check is
--   unchanged.
-- =============================================================================
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $pre$
BEGIN
    IF md5(pg_get_functiondef('public.run_trivia_economy_audit_v1()'::regprocedure))
       IS DISTINCT FROM 'f751513b1a1d7b802a9a78bb990b0dce' THEN
        RAISE EXCEPTION 'pre-flight failed: run_trivia_economy_audit_v1 changed since it was read';
    END IF;
END
$pre$;

DO $mig$
DECLARE
    d text := pg_get_functiondef('public.run_trivia_economy_audit_v1()'::regprocedure);
    n text;
BEGIN
    n := replace(d,
        E'    SELECT count(*) INTO v_duplicate_refs\n      FROM (\n',
        E'    -- A valid unique index refuses a duplicate reference when it is written, so\n'
     || E'    -- its presence is the proof; the 30-day scan runs only if it is gone (ledger 193).\n'
     || E'    IF EXISTS (\n'
     || E'        SELECT 1 FROM pg_catalog.pg_index i\n'
     || E'         WHERE i.indrelid = ''public.diamond_transactions''::regclass\n'
     || E'           AND i.indisunique AND i.indisvalid AND i.indisready AND i.indexprs IS NULL\n'
     || E'           AND pg_catalog.pg_get_expr(i.indpred, i.indrelid) = ''(reference_id IS NOT NULL)''\n'
     || E'           AND (SELECT array_agg(a.attname::text ORDER BY a.attname::text)\n'
     || E'                  FROM pg_catalog.pg_attribute a\n'
     || E'                 WHERE a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey::int2[]))\n'
     || E'               IN (ARRAY[''reference_id''], ARRAY[''reference_id'', ''user_id''])\n'
     || E'    ) THEN\n'
     || E'        v_duplicate_refs := 0;\n'
     || E'    ELSE\n'
     || E'    SELECT count(*) INTO v_duplicate_refs\n      FROM (\n');
    IF n = d THEN RAISE EXCEPTION 'anchor missing: duplicate scan'; END IF;
    d := n;
    n := replace(d,
        E'          HAVING count(*) > 1\n      ) duplicate_group;\n',
        E'          HAVING count(*) > 1\n      ) duplicate_group;\n    END IF;\n');
    IF n = d THEN RAISE EXCEPTION 'anchor missing: duplicate scan end'; END IF;
    EXECUTE n;
END
$mig$;

-- The audit now completes well inside the 8 s service_role limit and is healthy.
DO $post$
DECLARE t0 timestamptz := clock_timestamp(); r jsonb; took numeric;
BEGIN
    r := public.run_trivia_economy_audit_v1();
    took := extract(epoch FROM clock_timestamp() - t0);
    IF (r ->> 'success')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'post-check failed: %', r; END IF;
    IF took >= 4 THEN RAISE EXCEPTION 'post-check failed: the audit still takes % s', round(took, 1); END IF;
    IF has_function_privilege('anon', 'public.run_trivia_economy_audit_v1()', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public.run_trivia_economy_audit_v1()', 'EXECUTE') THEN
        RAISE EXCEPTION 'post-check failed: a client role can execute the audit';
    END IF;
END
$post$;
COMMIT;

-- ROLLBACK: reinstall the previous body (its newest full definition in this
-- repository) as a new migration.
