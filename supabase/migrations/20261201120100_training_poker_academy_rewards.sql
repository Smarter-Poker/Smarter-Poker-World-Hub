-- ═══════════════════════════════════════════════════════════════════════════
-- 20261201120100_training_poker_academy_rewards.sql
-- ═══════════════════════════════════════════════════════════════════════════
-- TIER:         3  (idempotent diamond_reward_catalog rows for Academy milestones)
-- AFFECTS:      public.diamond_reward_catalog (6 new lifetime server-only rows)
-- IRREVERSIBLE: no
--
-- WHY:
--   Registers the 6 lifetime Zero-to-Hero Poker Academy milestone rewards in
--   public.diamond_reward_catalog so pages/api/training/academy/grade.js can
--   delegate payouts strictly to public.award_diamonds_v2 (service_role only,
--   server-resolved amounts, lifetime dedup, platform circuit-breaker enforced).
--   Total lifetime payout across all 5 phases + graduation = 300 Diamonds ($3).
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

DO $$
BEGIN
    IF to_regprocedure('public.award_diamonds_v2(uuid,text,text,text,jsonb)') IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: public.award_diamonds_v2 is missing';
    END IF;
END $$;

INSERT INTO public.diamond_reward_catalog (
    action_key,
    diamonds,
    max_per_day,
    counts_toward_daily_cap,
    lifetime,
    category,
    active
) VALUES
    ('academy_phase_1_complete',     25,  1, false, true, 'training', true),
    ('academy_phase_2_complete',     30,  1, false, true, 'training', true),
    ('academy_phase_3_complete',     40,  1, false, true, 'training', true),
    ('academy_phase_4_complete',     50,  1, false, true, 'training', true),
    ('academy_phase_5_complete',     55,  1, false, true, 'training', true),
    ('academy_zero_to_hero_graduate', 100, 1, false, true, 'training', true)
ON CONFLICT (action_key) DO UPDATE SET
    diamonds                = EXCLUDED.diamonds,
    max_per_day             = EXCLUDED.max_per_day,
    counts_toward_daily_cap = EXCLUDED.counts_toward_daily_cap,
    lifetime                = EXCLUDED.lifetime,
    category                = EXCLUDED.category,
    active                  = EXCLUDED.active,
    updated_at              = NOW();

DO $$
BEGIN
    IF (
        SELECT count(*)
          FROM public.diamond_reward_catalog
         WHERE action_key IN (
             'academy_phase_1_complete',
             'academy_phase_2_complete',
             'academy_phase_3_complete',
             'academy_phase_4_complete',
             'academy_phase_5_complete',
             'academy_zero_to_hero_graduate'
         )
           AND active = true
           AND lifetime = true
    ) <> 6 THEN
        RAISE EXCEPTION 'post-apply failed: expected 6 active lifetime academy reward rows';
    END IF;
END $$;

COMMIT;
