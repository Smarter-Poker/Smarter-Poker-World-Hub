-- ═══════════════════════════════════════════════════════════════════════
-- 20261211160100_academy_first_week_at_the_tables.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        3 (new table, new Diamond reward catalog row)
-- AUTHOR:      Claude (Poker Academy learning features, lane 3, 2026-12-11)
-- AFFECTS:     public.academy_first_week_days (new),
--              public.diamond_reward_catalog (1 row: academy_first_week_day)
-- IRREVERSIBLE: no (rollback section below)
--
-- WHY:
--   Owner order (2026-12-11): after Course 1 graduation, a 7-day "First Week
--   At The Tables" plan on the Academy home: one goal per day, one hand to
--   review, a small Diamond reward per completed day paid through the
--   platform's existing idempotent path, capped so it cannot be farmed.
--   (The session coaching read is its own migration, 20261211160200: the
--   live-table DDL guard refuses a message that mixes table DDL with the
--   name of a live table, so this file names none.)
--
-- HOW:
--   - academy_first_week_days: one row per completed day. PRIMARY KEY
--     (user_id, day_number) means a day completes once; UNIQUE (user_id,
--     completed_on) means at most one day per America/Chicago calendar day,
--     so the week takes at least seven days. Written only by the service
--     role through POST /api/training/academy/first-week, which also
--     requires a graduate with saved limits and the days in order.
--   - Catalog row academy_first_week_day: 5 Diamonds, max 1 per Chicago
--     day, not lifetime (seven targets), and off the wallet daily cap like
--     every other Academy row (counts_toward_daily_cap = false; the DR7
--     per-engine daily cap of catalog_v2 still applies at the ledger).
--     award_diamonds_v2 pays reference
--     'academy_first_week_day:day-<n>:<user>' once, ever, so the whole plan
--     pays at most 7 x 5 = 35 Diamonds per account at the 1x multiplier
--     (award_diamonds_v2 applies profiles.diamond_multiplier to every
--     catalog amount, this one included). The receipt is the
--     academy_milestones row 'academy_first_week_day:day-<n>'. Diamonds
--     only: nothing here touches chips.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL lock_timeout = '3s';

DO $$
BEGIN
    IF to_regprocedure('public.award_diamonds_v2(uuid,text,text,text,jsonb)') IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: public.award_diamonds_v2 is missing';
    END IF;
    IF to_regclass('public.academy_first_week_days') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: public.academy_first_week_days already exists';
    END IF;
    IF to_regclass('public.academy_milestones') IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: public.academy_milestones is missing';
    END IF;
    IF EXISTS (SELECT 1 FROM public.diamond_reward_catalog WHERE action_key = 'academy_first_week_day') THEN
        RAISE EXCEPTION 'pre-flight failed: the academy_first_week_day catalog row already exists';
    END IF;
END $$;

CREATE TABLE public.academy_first_week_days (
    user_id            uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    day_number         smallint NOT NULL CHECK (day_number BETWEEN 1 AND 7),
    completed_on       date NOT NULL,
    hand_id            text NOT NULL CHECK (char_length(hand_id) BETWEEN 1 AND 32),
    selected_option_id text NOT NULL CHECK (char_length(selected_option_id) BETWEEN 1 AND 16),
    hand_correct       boolean NOT NULL,
    created_at         timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, day_number),
    CONSTRAINT academy_first_week_days_one_per_date UNIQUE (user_id, completed_on)
);

ALTER TABLE public.academy_first_week_days ENABLE ROW LEVEL SECURITY;

CREATE POLICY academy_first_week_days_read_own ON public.academy_first_week_days
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

REVOKE ALL ON TABLE public.academy_first_week_days FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.academy_first_week_days TO authenticated;
GRANT SELECT, INSERT ON TABLE public.academy_first_week_days TO service_role;

INSERT INTO public.diamond_reward_catalog
    (action_key, diamonds, max_per_day, counts_toward_daily_cap, lifetime, category, active)
VALUES
    ('academy_first_week_day', 5, 1, false, false, 'training', true);

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.diamond_reward_catalog
                   WHERE action_key = 'academy_first_week_day' AND diamonds = 5 AND max_per_day = 1
                     AND NOT lifetime AND NOT counts_toward_daily_cap AND active) THEN
        RAISE EXCEPTION 'post-apply failed: academy_first_week_day catalog row is not 5, one a day, off-cap, active';
    END IF;
    IF NOT (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = 'public.academy_first_week_days'::regclass) THEN
        RAISE EXCEPTION 'post-apply failed: academy_first_week_days has no row level security';
    END IF;
    IF has_table_privilege('authenticated', 'public.academy_first_week_days', 'INSERT')
       OR has_table_privilege('authenticated', 'public.academy_first_week_days', 'UPDATE')
       OR has_table_privilege('authenticated', 'public.academy_first_week_days', 'DELETE')
       OR has_table_privilege('anon', 'public.academy_first_week_days', 'SELECT')
       OR has_table_privilege('anon', 'public.academy_first_week_days', 'INSERT') THEN
        RAISE EXCEPTION 'post-apply failed: a learner can write their own first-week day';
    END IF;
    IF NOT has_table_privilege('service_role', 'public.academy_first_week_days', 'INSERT')
       OR has_table_privilege('service_role', 'public.academy_first_week_days', 'UPDATE')
       OR has_table_privilege('service_role', 'public.academy_first_week_days', 'DELETE') THEN
        RAISE EXCEPTION 'post-apply failed: a completed first-week day is not insert-only for service_role';
    END IF;
END $$;

COMMIT;

-- ROLLBACK (copy-paste):
-- BEGIN;
-- UPDATE public.diamond_reward_catalog SET active = false WHERE action_key = 'academy_first_week_day';
-- DROP TABLE IF EXISTS public.academy_first_week_days;
-- COMMIT;
-- (Completed days then stop paying.)
