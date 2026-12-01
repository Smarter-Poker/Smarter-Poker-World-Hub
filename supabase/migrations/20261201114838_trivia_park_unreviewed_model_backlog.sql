-- ============================================================================
-- trivia_park_unreviewed_model_backlog
--
-- WHAT: every question waiting in trivia_review_queue_v1 that the model writer
--   (source 'cron-generate:grok-3-mini') produced is parked in trivia_question_quarantine
--   with reason 'model_written_never_fully_reviewed'. Nothing is deleted; each row is
--   released with trivia_release_question_quarantine_v1 if a person reviews it.
--
-- WHY: since 20261130040706 a question is served only with a verified full review of
--   its served revision. Model-written questions never get one on a schedule, and the
--   2026-11-29 audit failed 64% of the ones a model had passed. The queue reached 3,302
--   (all model-written, 2026-09-06 to 2026-12-01); TriviaReviewQueueBacklog fired
--   permanently and the writer's own backlog gate blocked it forever. The writer no longer
--   runs on the schedule (pages/api/cron/generate-trivia.js, same change), so the queue
--   now holds only what an operator asks for.
--
-- HOW: preflight that the queue is entirely model-written and within the expected size,
--   park each through the owning function, postflight that the queue is empty of them and
--   the servable pool did not change.
-- ============================================================================

BEGIN;
SET LOCAL statement_timeout = '300s';

DO $park$
DECLARE
    c_actor constant text := 'claude-opus-5-5 trivia sweep 2026-12-01';
    v_total int;
    v_model int;
    v_pool_before bigint;
    v_pool_after bigint;
    v_res jsonb;
    v_parked int := 0;
    r record;
BEGIN
    SELECT count(*), count(*) FILTER (WHERE q.source = 'cron-generate:grok-3-mini')
      INTO v_total, v_model
      FROM public.trivia_review_queue_v1 rq JOIN public.trivia_questions q ON q.id = rq.question_id;
    IF v_total <> v_model THEN
        RAISE EXCEPTION 'preflight: % queued questions are not model-written; review them first', v_total - v_model;
    END IF;
    IF v_model > 4000 THEN
        RAISE EXCEPTION 'preflight: % queued questions is more than the 3,302 measured; re-measure', v_model;
    END IF;
    SELECT count(*) INTO v_pool_before FROM public.trivia_eligible_question_pool_v1;

    FOR r IN SELECT rq.question_id FROM public.trivia_review_queue_v1 rq LOOP
        v_res := public.trivia_quarantine_question_v1(r.question_id, 'model_written_never_fully_reviewed',
            'review', c_actor,
            jsonb_build_object('why', 'Model-written; never received the full review 20261130040706 requires; '
                || 'the scheduled writer is retired. Release after a person reviews it.'));
        IF COALESCE((v_res ->> 'success')::boolean, false) IS NOT TRUE THEN
            RAISE EXCEPTION 'park failed for %: %', r.question_id, v_res;
        END IF;
        v_parked := v_parked + 1;
    END LOOP;

    SELECT count(*) INTO v_pool_after FROM public.trivia_eligible_question_pool_v1;
    IF v_pool_after <> v_pool_before THEN
        RAISE EXCEPTION 'postflight: the servable pool moved from % to %', v_pool_before, v_pool_after;
    END IF;
    IF EXISTS (SELECT 1 FROM public.trivia_review_queue_v1 rq JOIN public.trivia_questions q ON q.id = rq.question_id
                WHERE q.source = 'cron-generate:grok-3-mini') THEN
        RAISE EXCEPTION 'postflight: model-written questions are still queued';
    END IF;
    RAISE NOTICE 'parked % model-written questions; servable pool unchanged at %', v_parked, v_pool_after;
END
$park$;

COMMIT;
