-- Ready-to-apply SQL migration for public.trivia_pool_batch_curate_v1
-- Fixes AND/OR operator precedence so pure profiles.is_admin = true admins
-- (without a separate trivia_operator_roles row) retain batch-curation
-- authority alongside trivia_operator_roles curators/supervisors.
--
-- Apply via Supabase SQL Editor or linked `supabase db push` once scheduled,
-- then copy into `supabase/migrations/<timestamp>_trivia_batch_curate_admin_precedence.sql`
-- so CHECK 17 (`check-migrations-applied.mjs`) verifies live parity.

BEGIN;

DO $migration$
DECLARE
    v_def text;
    v_patched text;
    v_old text := $old$    v_has_authority := COALESCE((v_context->>'allowed')::boolean, false)
        AND (
            (v_context->'roles') ?| ARRAY['supervisor', 'question_curator']
            OR (v_context->'capabilities') ?| ARRAY['question_quarantine', 'question_release']
            OR COALESCE(v_is_admin, false)
        );$old$;
    v_new text := $new$    v_has_authority := COALESCE(v_is_admin, false)
        OR (
            COALESCE((v_context->>'allowed')::boolean, false)
            AND (
                (v_context->'roles') ?| ARRAY['supervisor', 'question_curator']
                OR (v_context->'capabilities') ?| ARRAY['question_quarantine', 'question_release']
            )
        );$new$;
BEGIN
    SELECT pg_get_functiondef(p.oid)
      INTO v_def
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'trivia_pool_batch_curate_v1';

    IF v_def IS NULL THEN
        RAISE EXCEPTION 'preflight: public.trivia_pool_batch_curate_v1 not found';
    END IF;

    IF strpos(v_def, v_new) > 0 THEN
        RAISE NOTICE 'trivia_pool_batch_curate_v1 already patched';
        RETURN;
    END IF;

    IF strpos(v_def, v_old) = 0 THEN
        RAISE EXCEPTION 'preflight: trivia_pool_batch_curate_v1 body diverged (md5 %)', md5(v_def);
    END IF;

    v_patched := replace(v_def, v_old, v_new);
    EXECUTE v_patched;

    REVOKE ALL ON FUNCTION public.trivia_pool_batch_curate_v1(uuid, uuid[], text, text)
        FROM PUBLIC, anon, authenticated, service_role;
    GRANT EXECUTE ON FUNCTION public.trivia_pool_batch_curate_v1(uuid, uuid[], text, text)
        TO service_role;
END;
$migration$;

NOTIFY pgrst, 'reload schema';

COMMIT;
