-- ═══════════════════════════════════════════════════════════════════════
-- 20261209231000_academy_felt_lab_champion_reward.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        3 (new lifetime Diamond reward row + new service-role RPC)
-- AUTHOR:      Claude (Poker Academy wave 3, Felt Lab Champion Run, 2026-12-09)
-- AFFECTS:     public.diamond_reward_catalog (1 row: academy_felt_lab_champion),
--              public.record_academy_felt_lab_champion (new)
-- IRREVERSIBLE: no (rollback section below)
--
-- WHY:
--   The felt-lab-champion badge (Felt Lab Tier 5 mastery) paid 0 Diamonds
--   because the browser scored the run and could fake it. The new
--   /api/training/academy/felt-champion-run issues a signed run (HMAC over
--   account, run id, seed, spot set and expiry), rebuilds the fifteen spots
--   from the seed and grades the learner's actions itself. A pass is 12 of
--   15 (the Tier 5 80% bar, with no coaching between spots). The graded
--   receipt is written only by that route, to public.academy_lab_runs with
--   lab_id 'felt-lab-champion' and mode 'champion_graded'; the
--   client-scored /api/training/academy/lab-run refuses that lab id, so the
--   browser cannot write a row that looks graded.
--   A pass now pays academy_felt_lab_champion: 25 Diamonds, lifetime, once,
--   not counted toward the daily cap, like the other Academy milestones.
--   The Academy lifetime reward total becomes 485 (was 460).
--
-- HOW:
--   - Upsert the catalog row. award_diamonds_v2 resolves the amount; the
--     ledger reference 'academy_felt_lab_champion:<user>' pays once.
--   - record_academy_felt_lab_champion(user, run) inserts the badge row only
--     when the named run is the caller's own server-graded, passed champion
--     run; a repeat returns false. Executable by service_role only.
--   - Until this file is installed the route still records the badge (0
--     Diamonds, 'pending'), and the next champion pass after install pays.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

DO $$
BEGIN
    IF to_regprocedure('public.award_diamonds_v2(uuid,text,text,text,jsonb)') IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: public.award_diamonds_v2 is missing';
    END IF;
    IF to_regclass('public.academy_lab_runs') IS NULL OR to_regclass('public.academy_milestones') IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: academy_lab_runs or academy_milestones is missing';
    END IF;
END $$;

INSERT INTO public.diamond_reward_catalog
    (action_key, diamonds, max_per_day, counts_toward_daily_cap, lifetime, category, active)
VALUES
    ('academy_felt_lab_champion', 25, 1, false, true, 'training', true)
ON CONFLICT (action_key) DO UPDATE SET
    diamonds                = EXCLUDED.diamonds,
    max_per_day             = EXCLUDED.max_per_day,
    counts_toward_daily_cap = EXCLUDED.counts_toward_daily_cap,
    lifetime                = EXCLUDED.lifetime,
    category                = EXCLUDED.category,
    active                  = EXCLUDED.active,
    updated_at              = NOW();

CREATE FUNCTION public.record_academy_felt_lab_champion(
    p_user_id uuid,
    p_run_id uuid
) RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    earned_at timestamptz;
    new_milestone uuid;
BEGIN
    SELECT r.created_at INTO earned_at
    FROM public.academy_lab_runs AS r
    WHERE r.id = p_run_id AND r.user_id = p_user_id
      AND r.lab_id = 'felt-lab-champion' AND r.mode = 'champion_graded' AND r.tier = 5
      AND r.total_count = 15 AND r.correct_count >= 12
      AND r.metadata ->> 'graded' = 'server'
      AND r.metadata ->> 'passed' = 'true';
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Felt Lab Champion requires a recorded, server-graded passing run' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.academy_milestones
        (user_id, milestone_key, badge_slug, diamonds_awarded, award_reason, awarded_at)
    VALUES (p_user_id, 'academy_felt_lab_champion', 'felt-lab-champion', 0, 'pending', earned_at)
    ON CONFLICT (user_id, milestone_key) DO NOTHING
    RETURNING id INTO new_milestone;

    RETURN new_milestone IS NOT NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.record_academy_felt_lab_champion(uuid, uuid)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_academy_felt_lab_champion(uuid, uuid)
    TO service_role;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.diamond_reward_catalog
                   WHERE action_key = 'academy_felt_lab_champion' AND diamonds = 25
                     AND lifetime AND NOT counts_toward_daily_cap AND active) THEN
        RAISE EXCEPTION 'post-apply failed: academy_felt_lab_champion catalog row is not 25 lifetime, off-cap, active';
    END IF;
    IF has_function_privilege('authenticated',
        'public.record_academy_felt_lab_champion(uuid,uuid)', 'EXECUTE') THEN
        RAISE EXCEPTION 'post-apply failed: authenticated can execute the Felt Lab Champion receipt';
    END IF;
END $$;

COMMIT;

-- ROLLBACK (copy-paste):
-- BEGIN;
-- UPDATE public.diamond_reward_catalog SET active = false WHERE action_key = 'academy_felt_lab_champion';
-- DROP FUNCTION IF EXISTS public.record_academy_felt_lab_champion(uuid, uuid);
-- COMMIT;
-- (Champion passes then record the badge as pending and pay nothing.)
