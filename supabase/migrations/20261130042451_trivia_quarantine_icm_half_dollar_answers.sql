-- ============================================================================
-- trivia_quarantine_icm_half_dollar_answers
--
-- WHAT: four verified-math ICM questions leave play.
--
-- WHY: the 2026-11-29 verified-math bank rounds ICM equity to whole dollars.
--   For these four spots the exact equity is a half dollar, so no whole-dollar
--   option is the single right answer, and the stored key is a floating-point
--   rounding of x.50 (for example Player C with 2,500 of 15,000 chips on a
--   $50/$30/$20 payout: 1/6 x 50 + 1/4 x 30 + 7/12 x 20 = $27.50, keyed $27).
--   Both the generator and the test's independent solver computed in floating
--   point and rounded the same way, so the test agreed with the wrong key. The
--   new exact solver (src/lib/trivia/verifiedMathSolver.mjs, BigInt over every
--   finishing order) re-checked all 2,674 bank questions: these four are the
--   only disagreements. The generator now refuses half-dollar equities.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $preflight$
BEGIN
    IF (SELECT count(*) FROM public.trivia_questions q
         WHERE q.id IN ('8573b206-0639-405d-8a34-339802ae8272', 'd705e8ed-5ce8-4237-893e-2c1a078e53e1',
                        'a2263291-1a61-46b0-8e0e-2a92129d6ff4', 'd2e5f898-b656-4af8-a840-f0df94456580')
           AND q.source = 'verified-math/1' AND q.category = 'icm_chip_ev') <> 4 THEN
        RAISE EXCEPTION 'expected the four verified-math ICM questions';
    END IF;
END
$preflight$;

SELECT public.trivia_quarantine_question_v1(x.id, 'audit_20261130_icm_half_dollar_answer', 'review',
       'migration trivia_quarantine_icm_half_dollar_answers',
       jsonb_build_object('note', 'exact ICM equity is a half dollar; no whole-dollar option is the single answer',
                          'checked_by', 'src/lib/trivia/verifiedMathSolver.mjs (exact BigInt ICM)'))
  FROM (VALUES ('8573b206-0639-405d-8a34-339802ae8272'::uuid), ('d705e8ed-5ce8-4237-893e-2c1a078e53e1'::uuid),
               ('a2263291-1a61-46b0-8e0e-2a92129d6ff4'::uuid), ('d2e5f898-b656-4af8-a840-f0df94456580'::uuid)) AS x(id);

DO $postflight$
BEGIN
    IF EXISTS (SELECT 1 FROM public.trivia_eligible_question_pool_v1 e
                WHERE e.question_id IN ('8573b206-0639-405d-8a34-339802ae8272', 'd705e8ed-5ce8-4237-893e-2c1a078e53e1',
                                        'a2263291-1a61-46b0-8e0e-2a92129d6ff4', 'd2e5f898-b656-4af8-a840-f0df94456580')) THEN
        RAISE EXCEPTION 'a half-dollar ICM question is still servable';
    END IF;
END
$postflight$;

COMMIT;
