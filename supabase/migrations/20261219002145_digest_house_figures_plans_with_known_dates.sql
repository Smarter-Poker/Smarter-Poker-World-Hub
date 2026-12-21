-- ============================================================================
-- 20261219002145_digest_house_figures_plans_with_known_dates.sql
-- ============================================================================
-- TIER:         2 (replaces one read-only report function; same signature,
--               same output shape, same figures; no table, row or grant changes)
-- AFFECTS:      public.fn_sp_digest_house_figures(date)
-- IRREVERSIBLE: no (rollback at the end)
--
-- WHY: the 7 AM Central digest has had no BBJ rake and no horse cash result
--   since the report for 2026-12-13: the function was cancelled at its 30 s
--   limit every morning.
--
-- ROOT CAUSE (EXPLAIN on production, 2026-12-18):
--   1. The report dates sat in a materialized `win` CTE, so the planner could
--      not see them. It expected 2,045,784 seats, where there are 12,909, and
--      chose to read all 20,627,996 rows of rake_attributions into a hash.
--   2. Known dates alone are not enough. The planner also cannot know that the
--      accounts that are not horses hold a tiny share of the seats, so for a
--      whole month (2026-11, 4,960,760 seats expected, 40,131 real) it picks
--      the same whole-table read even with literal dates. The report would
--      have stopped again before the month was out.
--   3. Looking up each seat's rake one row at a time waits for the disk once
--      or more per seat (15.0 s for 2026-12-01 to 12-17, over 29 s for a month).
--
-- FIX:
--   * plpgsql: the dates are worked out into variables first, and every run is
--     planned for its own dates (plan_cache_mode = force_custom_plan, as
--     fn_sp_digest_daily_results_compute already does).
--   * Seats are read account by account from their covering index, and rake
--     account by account from (player_id, created_at). OFFSET 0 keeps the
--     planner from turning either into a whole-table read, whatever it guesses.
--   * random_page_cost = 4 for this function only: the rake rows are then read
--     as a bitmap, which fetches many pages at once instead of one at a time.
--   rake_attributions is unique on (hand_id, player_id) and the join is still on
--   exactly those two columns, so the figures cannot change. The created_at
--   bound only skips rows written more than a day before the first hand of the
--   window; a row is written after its hand ends (0.4 s to 34 s after, across
--   2026-12-01 to 12-17), and there is no upper bound, so a late row still counts.
--   The 30 s limit is not raised.
--
-- Measured read-only on production with these reads (data partly in memory):
--   2026-12-01 to 12-17 in 0.6 s, all of 2026-11 in 4.3 s.
-- Law: __tests__/digest-house-figures-plans-with-known-dates.law.test.mjs
-- Native proof: scripts/verify-digest-player-report-postgres.mjs
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $pre$
BEGIN
  IF md5(pg_get_functiondef('public.fn_sp_digest_house_figures(date)'::regprocedure))
     IS DISTINCT FROM '421e7f6f2f1318c8a60eb1f18680b7dd' THEN
    RAISE EXCEPTION 'pre-flight failed: fn_sp_digest_house_figures changed since it was read';
  END IF;
END $pre$;

CREATE OR REPLACE FUNCTION public.fn_sp_digest_house_figures(p_day date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET statement_timeout TO '30s'
 SET plan_cache_mode TO 'force_custom_plan'
 SET random_page_cost TO '4'
AS $function$
DECLARE
 v_week date := p_day-6;
 v_month date := date_trunc('month',p_day)::date;
 v_first date := LEAST(p_day-6,date_trunc('month',p_day)::date);
 v_from timestamptz := v_first::timestamp AT TIME ZONE 'America/Chicago';
 v_to timestamptz := (p_day+1)::timestamp AT TIME ZONE 'America/Chicago';
 v_arena uuid := public.fn_diamond_arena_club();
BEGIN
RETURN (
WITH days AS MATERIALIZED (
 SELECT m.day,
 COALESCE((dr.result->'reconciliation'->>'bbj')::numeric,(m.metrics#>>'{money,bbj_contributions}')::numeric,0) bbj,
 COALESCE((dr.result->'reconciliation'->>'cash_rake')::numeric,(m.metrics#>>'{money,cash_rake}')::numeric,0) cash_rake,
 (m.metrics#>>'{play,horse_net_bb}')::numeric horse_net_bb_utc
 FROM public.sp_daily_metrics m
 LEFT JOIN public.sp_digest_daily_results_snapshots dr ON dr.day=m.day
 WHERE m.day BETWEEN v_first AND p_day
), seats AS MATERIALIZED (
 -- Every chip cash seat of an account that is not a horse, one account at a time.
 SELECT f.hand_id,f.user_id,f.net,(f.played_at AT TIME ZONE 'America/Chicago')::date AS day
 FROM public.profiles p
 CROSS JOIN LATERAL (
  SELECT h.hand_id,h.user_id,h.net,h.played_at FROM public.ca_hand_facts h
  WHERE h.user_id=p.id AND h.tournament_id IS NULL
  AND h.played_at >= v_from AND h.played_at < v_to
  AND h.club_id IS DISTINCT FROM v_arena
  OFFSET 0) f
 WHERE NOT COALESCE(p.is_horse,false)
), paid AS MATERIALIZED (
 -- The rake and BBJ those accounts were attributed, one account at a time.
 SELECT a.* FROM (SELECT DISTINCT user_id FROM seats) u
 CROSS JOIN LATERAL (
  SELECT r.hand_id,r.player_id,r.rake_amount,r.bbj_attributed_contribution
  FROM public.rake_attributions r
  WHERE r.player_id=u.user_id AND r.club_id IS NOT NULL
  AND r.created_at >= v_from-interval '1 day'
  OFFSET 0) a
), others AS MATERIALIZED (
 SELECT s.day, sum(s.net) net, sum(COALESCE(a.rake_amount,0)) rake,
 sum(COALESCE(a.bbj_attributed_contribution,0)) bbj
 FROM seats s LEFT JOIN paid a ON a.hand_id=s.hand_id AND a.player_id=s.user_id
 GROUP BY 1
), horse AS (
 SELECT d.day, d.bbj, d.horse_net_bb_utc,
 -(d.cash_rake+d.bbj)-COALESCE(o.net,0) net,
 d.cash_rake-COALESCE(o.rake,0) rake,
 d.bbj-COALESCE(o.bbj,0) bbj_paid,
 -(COALESCE(o.net,0)+COALESCE(o.rake,0)+COALESCE(o.bbj,0)) vs_others
 FROM days d LEFT JOIN others o ON o.day=d.day
), agg AS (
 SELECT
 (SELECT jsonb_build_object('net',round(net,2),'rake',round(rake,2),'bbj',round(bbj_paid,2),
   'vs_others',round(vs_others,2),'net_bb_utc',horse_net_bb_utc,'days',1)
  FROM horse WHERE horse.day=p_day) hd,
 (SELECT jsonb_build_object('net',round(sum(net),2),'rake',round(sum(rake),2),'bbj',round(sum(bbj_paid),2),
   'vs_others',round(sum(vs_others),2),'net_bb_utc',sum(horse_net_bb_utc),'days',count(*))
  FROM horse WHERE horse.day>=v_month) hm,
 (SELECT round(bbj,2) FROM days WHERE days.day=p_day) bd,
 (SELECT round(sum(bbj),2) FROM days WHERE days.day>=v_week) bw,
 (SELECT count(*) FROM days WHERE days.day>=v_week) bwn,
 (SELECT round(sum(bbj),2) FROM days WHERE days.day>=v_month) bm,
 (SELECT count(*) FROM days WHERE days.day>=v_month) bmn
)
SELECT jsonb_build_object('day',p_day,'week_from',v_week,'month_from',v_month,
 'bbj_rake',jsonb_build_object('day',agg.bd,'week',agg.bw,'week_days',agg.bwn,'month',agg.bm,'month_days',agg.bmn),
 'horse_cash',jsonb_build_object('day',agg.hd,'month',CASE WHEN (agg.hm->>'days')::int>0 THEN agg.hm END),
 'basis','Central days from the nightly snapshots. BBJ rake is the cash pots'' bad beat jackpot drop. Horse cash result is chips: the day''s cash rake and BBJ less every other account''s cash result; tournaments are excluded.',
 'generated_at',clock_timestamp())
FROM agg);
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_sp_digest_house_figures(date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fn_sp_digest_house_figures(date) TO service_role;

-- The newest snapshot day must report, inside half of the 30 s limit.
DO $post$
DECLARE v_day date; v_report jsonb; v_started timestamptz; v_ms numeric;
BEGIN
 IF (SELECT count(*) FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='fn_sp_digest_house_figures')<>1
 OR has_function_privilege('anon','public.fn_sp_digest_house_figures(date)','EXECUTE')
 OR has_function_privilege('authenticated','public.fn_sp_digest_house_figures(date)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.fn_sp_digest_house_figures(date)','EXECUTE') THEN
  RAISE EXCEPTION 'post-apply assertion failed: digest house figures access';
 END IF;
 SELECT max(day) INTO v_day FROM public.sp_daily_metrics;
 v_started := clock_timestamp();
 v_report := public.fn_sp_digest_house_figures(v_day);
 v_ms := extract(epoch FROM clock_timestamp()-v_started)*1000;
 IF v_report#>>'{bbj_rake,day}' IS NULL OR v_report#>>'{horse_cash,day,net}' IS NULL
 OR v_report#>>'{horse_cash,month,net}' IS NULL THEN
  RAISE EXCEPTION 'post-apply assertion failed: no figures for %: %', v_day, v_report;
 END IF;
 IF v_ms >= 15000 THEN
  RAISE EXCEPTION 'post-apply assertion failed: digest house figures took % ms', round(v_ms);
 END IF;
END $post$;

COMMIT;

-- Rollback (as a new migration): CREATE OR REPLACE with the body kept in
-- __tests__/digest-house-figures-installed.sql. That body times out; prefer a forward fix.
