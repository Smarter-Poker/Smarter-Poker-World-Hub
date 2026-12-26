-- 20261226150500_a_match_in_play_is_not_a_late_settlement
-- TIER: 2. AFFECTS: trivia_ledger_health_v1 (one condition), new trivia_ledger_settlement_due_at.
-- IRREVERSIBLE: no. ROLLBACK: re-create trivia_ledger_health_v1 from 20260930043221 / its installed body
--   md5 3c3216fa13a759c804f84ffaef5855aa, then drop trivia_ledger_settlement_due_at.
--
-- WHY. Alert 464159 (7:45 AM Central, 2026-12-26): trivia-economy-audit answered 503 for one settlement "past its
-- limit". The match had started at 7:25 and its players have 30 minutes, so nothing was late. The check counted the
-- five minutes from the moment the stakes were locked, which is when a match STARTS. Any PvP match longer than five
-- minutes that was still being played at 7:45 raised it; the nightly PvP check leaves such a match on purpose.
--
-- HOW. A settlement is late against the moment it falls due. A PvP match still being played falls due when the hourly
-- sweep after its deadline has had its turn; a finished one when it finished. Tournaments are unchanged. The limits
-- in trivia_ledger_config are unchanged, and every other finding is unchanged.

BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '15s';

DO $pre$
BEGIN
  IF md5(pg_get_functiondef('public.trivia_ledger_health_v1()'::regprocedure)) <> '3c3216fa13a759c804f84ffaef5855aa' THEN
    RAISE EXCEPTION 'trivia_ledger_health_v1 is not the body this migration read';
  END IF;
  IF to_regprocedure('public.trivia_ledger_settlement_due_at(text,uuid,timestamptz)') IS NOT NULL THEN
    RAISE EXCEPTION 'trivia_ledger_settlement_due_at already exists';
  END IF;
END $pre$;

CREATE FUNCTION public.trivia_ledger_settlement_due_at(p_subject_type text, p_subject_id uuid, p_locked_at timestamptz)
RETURNS timestamptz
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE WHEN p_subject_type <> 'pvp_match' THEN p_locked_at ELSE COALESCE((
    SELECT CASE WHEN m.completed_at IS NOT NULL THEN GREATEST(m.completed_at, p_locked_at)
                ELSE COALESCE(m.deadline_at, p_locked_at) + interval '1 hour' END
      FROM public.trivia_pvp_matches m WHERE m.id = p_subject_id), p_locked_at) END
$function$;
REVOKE ALL ON FUNCTION public.trivia_ledger_settlement_due_at(text, uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_ledger_settlement_due_at(text, uuid, timestamptz) TO service_role;

DO $edit$
DECLARE
  v_def text := pg_get_functiondef('public.trivia_ledger_health_v1()'::regprocedure);
  v_old constant text := $o$   WHERE s.state = 'locked' AND s.locked_at < now() - make_interval(secs => public.trivia_ledger_config_value(
           CASE WHEN s.subject_type = 'pvp_match' THEN 'pvp_settlement_slo_seconds' ELSE 'tournament_settlement_slo_seconds' END));$o$;
  v_new constant text := $n$   WHERE s.state = 'locked' AND public.trivia_ledger_settlement_due_at(s.subject_type, s.subject_id, s.locked_at)
         < now() - make_interval(secs => public.trivia_ledger_config_value(
           CASE WHEN s.subject_type = 'pvp_match' THEN 'pvp_settlement_slo_seconds' ELSE 'tournament_settlement_slo_seconds' END));$n$;
BEGIN
  EXECUTE replace(v_def, v_old, v_new);
  IF md5(pg_get_functiondef('public.trivia_ledger_health_v1()'::regprocedure)) <> '617d1b4a686df48e1239131f4023c40b' THEN
    RAISE EXCEPTION 'trivia_ledger_health_v1 did not become the expected body';
  END IF;
END $edit$;

COMMIT;
