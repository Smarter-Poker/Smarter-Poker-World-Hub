-- ═══════════════════════════════════════════════════════════════════════
-- 20261210150213_reward_integrity_snapshot_is_a_reader_not_a_sweep.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        1
-- AUTHOR:      Production Alerts fleet (PRIMARY lane)
-- AFFECTS:     public.ca_check_sweep_exemptions (one row)
-- IRREVERSIBLE: no
--
-- WHY:
--   20261209165352_reward_integrity_snapshot.sql created
--   public.reward_integrity_snapshot_v1(p_streak_hashes text[],
--   p_mission_hashes text[]). Its name matches the orphaned-check predicate
--   in public.fn_ca_orphaned_checks() ('integrity'), it is not a trivia_/pnm_
--   RPC, and its arguments carry none of the "door" words, so the daily
--   fn_ca_orphaned_checks_watch opened drift incident 778d0d84
--   (orphaned-checks:2026-12-10, 06:18 UTC) and the 06:10 chip-integrity
--   attestation reported attention needed. The function is not a forgotten
--   sweep: it is the bounded read-only snapshot that the owner liability API
--   (pages/api/admin/diamond-liability.js, REWARD_INTEGRITY_RPC) calls with
--   the caller's own cohort hashes. A schedule has no cohorts to pass. The
--   watch's own instruction for that case is an exemption with its reason.
--
--   The root cause is that the creating migration did not carry the reason.
--   __tests__/a-caller-driven-integrity-rpc-carries-its-exemption.test.mjs
--   now refuses a World Hub migration that creates such a function without
--   one, so the next one cannot open the same incident.
--
-- HOW:
--   * Refuse to run unless the function still exists with these arguments.
--   * Record the exemption with its reason (idempotent).
--   * Assert fn_ca_orphaned_checks() no longer names it. The watch then
--     closes 778d0d84 itself on its next run ("A WATCH CLOSES WHAT IT
--     OPENED"); this migration writes no incident row.
--   No DDL, no money, no seats. Plain DML on one small table.
--
-- ROLLBACK:
--   DELETE FROM public.ca_check_sweep_exemptions WHERE proname = 'reward_integrity_snapshot_v1';
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '15s';

DO $pre$
BEGIN
  IF to_regprocedure('public.reward_integrity_snapshot_v1(text[],text[])') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: public.reward_integrity_snapshot_v1(text[],text[]) is absent';
  END IF;
  IF to_regclass('public.ca_check_sweep_exemptions') IS NULL
     OR to_regprocedure('public.fn_ca_orphaned_checks()') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: the orphaned-check registry is absent';
  END IF;
END
$pre$;

INSERT INTO public.ca_check_sweep_exemptions (proname, reason)
VALUES (
  'reward_integrity_snapshot_v1',
  'World Hub owner diamond-liability reader RPC (pages/api/admin/diamond-liability.js): a bounded read-only snapshot over the caller''s own streak and mission cohort hashes. A schedule has no cohorts to pass; it answers a question an operator asked. Not a Club Arena chip-ledger sweep check.'
)
ON CONFLICT (proname) DO NOTHING;

DO $post$
BEGIN
  IF EXISTS (SELECT 1 FROM public.fn_ca_orphaned_checks() o WHERE o.proname = 'reward_integrity_snapshot_v1') THEN
    RAISE EXCEPTION 'post-check failed: fn_ca_orphaned_checks() still names reward_integrity_snapshot_v1';
  END IF;
END
$post$;

COMMIT;
