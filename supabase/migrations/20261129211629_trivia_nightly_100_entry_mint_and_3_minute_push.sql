-- ============================================================================
-- trivia_nightly_100_entry_mint_and_3_minute_push
-- ============================================================================
-- TIER:        3
-- AUTHOR:      Claude (owner direction 2026-11-29, Dan)
-- AFFECTS:     public.trivia_rules_versions (+ tournament.nightly@2),
--              public.trivia_dispatch_nightly_reminders_v1(uuid,integer) (3-minute lead, entrants),
--              public.trivia_tournament_round_live_push_v1() (trigger function, new),
--              public.trivia_rules_current (tournament.nightly -> @2),
--              public.trivia_rules_snapshot_guard()          (reprice clause),
--              public.trivia_tournament_v2_row_contract()    (reprice clause),
--              public.trivia_ledger_write_guard()            (reprice clause),
--              public.trivia_tournament_reprice_unopened_v1(uuid,text) (new),
--              every unopened public nightly instance (re-priced 10 -> 100),
--              public.trivia_ledger_config (ceilings, warning level),
--              public.trivia_treasury_mint_to_reserve_v1(text,bigint) (new: the Mint),
--              public.trivia_ledger_treasury_guard(bigint) (auto-mint before refusal),
--              treasury:trivia (minted up to 100,000),
--              public.trivia_tournament_recycle_horse_rake_v1() (trigger function, new)
-- SPLIT:        the two triggers are created by the companion migration
--              trivia_nightly_recycle_and_round_live_triggers (the live-table DDL
--              check scans a whole query's text, and this file names live tables).
-- IRREVERSIBLE: no (additive rules version, replaceable functions, balanced
--              ledger journals; see FORWARD ROLLBACK at the end)
--
-- WHY:
--   1. Owner direction 2026-11-29: "IT SHOULD BE 100 DIAMONDS TO ENTER".
--      tournament.nightly@1 (provisional, chosen by Phase 2) charged 10. A new
--      immutable rules version @2 carries entry.fee = 100; every other term is
--      byte-for-byte the @1 canonical.
--   2. The already-published nightly instances (tonight through Dec 6)
--      snapshot @1 and the snapshot guards make that immutable, so without a
--      sanctioned path the 100-diamond entry would only start on Dec 7. All
--      eight have ZERO entrants, ZERO settlement participants and ZERO held
--      diamonds (read 2026-11-29 20:10 UTC). An instance whose horse population
--      has begun (inside 55 minutes of start) or that already holds an entry
--      keeps its published price. trivia_tournament_reprice_unopened_v1
--      is the one audited door: it refuses unless the instance is unopened,
--      empty, before horse population, with a clean open settlement, then moves
--      the instance AND its settlement to the current rules together and writes
--      a rules_repriced event to both histories. The three guards accept that
--      change only inside that function's transaction-local authority.
--   3. 1v1 against a Smarter Horse has been failing for every real player since
--      2026-11-25: trivia_competitive_pvp_match_cutover requires the treasury to
--      hold 25,000 available diamonds, and the nightly horse rake (10% of every
--      house-funded horse entry, credited to house:rake:tournament) drained
--      treasury:trivia from 25,000 to 24,160. Proven 2026-11-29:
--      trivia_competitive_release_required_v1('pvp_horses') raises
--      'competitive_cutover_not_ready: pvp horse parent or treasury reserve'.
--   4. At 100 diamonds a full 256-seat horse fill holds 25,600 treasury diamonds
--      for the hour of the event. The treasury must cover that hold PLUS the
--      25,000 1v1 reserve, and the 10,000 daily/exposure ceilings would refuse
--      every horse seat after the 100th.
--
-- HOW:
--   a. Insert tournament.nightly@2 (fee 100, provisional false) and point
--      trivia_rules_current at it.
--   b. Add the reprice door + guard clauses; re-price every unopened public
--      nightly instance; assert all are @2 / 100.
--   c. Raise treasury_daily_subsidy_ceiling and treasury_exposure_ceiling to
--      150,000; raise treasury_warning_level to 35,000.
--   d. Owner direction 2026-11-29 (Dan, 14:21 CT): "ALL WORLD HUB GAMES AND
--      GUARANTEES LIKE THIS SHOULD COME FROM THE MINT FOR DIAMONDS ... DON'T LET
--      LACK OF DIAMONDS BE AN ISSUE AGAIN". trivia_treasury_mint_to_reserve_v1
--      mints from platform issuance (the Mint) back up to 100,000 whenever the
--      treasury is under 60,000. It runs now, after every nightly settlement,
--      and inside trivia_ledger_treasury_guard before any Smarter Horse seat
--      (tournament or 1v1) could be refused for the floor. Every top-up is a
--      balanced two-line journal with its own idempotency key and approval
--      record; no player wallet is touched.
--   e. Root cause of the drain: AFTER a nightly instance settles, return the
--      rake taken on house-funded Smarter Horse entries from
--      house:rake:tournament to treasury:trivia through the existing
--      trivia_ledger_treasury_fund('house_revenue') path (idempotent per
--      tournament). Rake on human entries is untouched. A recycle failure is
--      recorded as an event and never blocks or rolls back settlement.
-- PART 2 (3-minute reminder and round-live push):
-- WHY (part 2):
--   Owner direction 2026-11-29: "USERS SHOULD GET A PUSH NOTIFICATION 3 MINUTES
--   BEFORE THE EVENT STARTS TO REMIND THEM". The reminder dispatcher sent its
--   push 20 minutes early (7:40 PM CT) and ONLY to players who had separately
--   tapped "Remind Me"; a player who paid to enter got nothing. On 2026-11-28 the
--   only human entrant received no reminder and was eliminated as a no-show.
--   Rounds 2+ open about every five minutes with a 60-second transition, so a
--   player who steps away between rounds is also no-showed without warning.
--
-- HOW (part 2):
--   1. trivia_dispatch_nightly_reminders_v1 keeps its signature and every
--      receipt/idempotency rule, but:
--        - the reminder lead is fixed at 3 minutes (the OpenClaw caller polls
--          every minute from 7:40 to 7:59 PM CT; the database now decides the
--          moment, so the push is handed off at 7:57 PM CT);
--        - every human entrant is enrolled automatically (in_app_push) before
--          the claim, alongside players who opted in without entering;
--        - copy says "Starts In 3 Minutes" and the link opens the exact event.
--   2. When the engine records round_opened, every human seat in that round
--      that has not opened its questions gets one push ("Round N Is Live"),
--      idempotent per player and round, only with an active device
--      subscription. Any failure is a WARNING and never blocks the engine.
-- PROOF: applied first inside a transaction ending ROLLBACK against production;
--      post-flight assertions below are the same checks.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

DO $preflight$
BEGIN
    IF md5(pg_catalog.pg_get_functiondef('public.trivia_rules_snapshot_guard()'::regprocedure))
           IS DISTINCT FROM 'fa7ce70d426fb774e9ef60ab71e242f9'
       OR md5(pg_catalog.pg_get_functiondef('public.trivia_tournament_v2_row_contract()'::regprocedure))
           IS DISTINCT FROM '5d081b81d713b7fc565a894a45687bef'
       OR md5(pg_catalog.pg_get_functiondef('public.trivia_ledger_write_guard()'::regprocedure))
           IS DISTINCT FROM '871e795afcfe5787ee276af04ecf209b'
       OR md5(pg_catalog.pg_get_functiondef('public.trivia_ledger_treasury_fund(text,integer,text,jsonb,text)'::regprocedure))
           IS DISTINCT FROM '9ebfb97df9e905cc1784982ffa000b48' THEN
        RAISE EXCEPTION 'pre-flight failed: a guard or ledger function changed since this migration was written';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.trivia_rules_versions WHERE id = 'tournament.nightly@1')
       OR (SELECT rules_version_id FROM public.trivia_rules_current WHERE rules_key = 'tournament.nightly')
           IS DISTINCT FROM 'tournament.nightly@1' THEN
        RAISE EXCEPTION 'pre-flight failed: tournament.nightly is not on @1';
    END IF;
    IF (SELECT rules #>> '{entry,fee}' FROM public.trivia_rules_versions WHERE id = 'tournament.nightly@1') <> '10' THEN
        RAISE EXCEPTION 'pre-flight failed: @1 entry fee is not 10';
    END IF;
    IF EXISTS (SELECT 1 FROM public.trivia_tournaments t
                WHERE t.schedule_kind = 'public_nightly'
                  AND t.lifecycle_state IN ('scheduled', 'registration')
                  AND t.start_time > public.trivia_tournament_clock() + interval '55 minutes'
                  AND (t.current_players <> 0
                       OR EXISTS (SELECT 1 FROM public.trivia_tournament_entrants e WHERE e.tournament_id = t.id))) THEN
        RAISE NOTICE 'an unopened nightly instance already has entrants; it keeps its published entry';
    END IF;
    IF (SELECT balance FROM public.trivia_ledger_accounts WHERE account_code = 'treasury:trivia') NOT BETWEEN 15000 AND 100000 THEN
        RAISE EXCEPTION 'pre-flight failed: treasury balance outside the reviewed range';
    END IF;
    IF to_regprocedure('public.trivia_tournament_reprice_unopened_v1(uuid,text)') IS NOT NULL
       OR to_regprocedure('public.trivia_treasury_mint_to_reserve_v1(text,bigint)') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: a function this migration creates already exists';
    END IF;
    IF position('treasury_daily_ceiling' IN pg_catalog.pg_get_functiondef('public.trivia_ledger_treasury_guard(bigint)'::regprocedure)) = 0
       OR position('treasury_exposure_ceiling' IN pg_catalog.pg_get_functiondef('public.trivia_ledger_treasury_guard(bigint)'::regprocedure)) = 0 THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_ledger_treasury_guard is not the reviewed shape';
    END IF;
END
$preflight$;

INSERT INTO public.trivia_rules_versions (
    id, rules_key, version, family, mode, provisional, approval_source, rules_canonical, rules_sha256)
SELECT 'tournament.nightly@2', 'tournament.nightly', 2, 'tournament', 'tournaments', false,
       'Owner direction 2026-11-29 (Dan): Nightly Trivia entry is 100 Diamonds',
       c.canonical, encode(extensions.digest(c.canonical, 'sha256'), 'hex')
  FROM (SELECT replace(replace(rv.rules_canonical,
                   '"fee":10,', '"fee":100,'),
                   '"provisional_note":"Economics chosen conservatively by Phase 2; owner may change them with a new version."',
                   '"provisional_note":"Owner direction 2026-11-29: entry fee 100 Diamonds; every other term is unchanged from tournament.nightly@1."')
               AS canonical
          FROM public.trivia_rules_versions rv
         WHERE rv.id = 'tournament.nightly@1') AS c
ON CONFLICT (id) DO NOTHING;

DO $rules$
DECLARE r1 jsonb; r2 jsonb;
BEGIN
    SELECT rules INTO r1 FROM public.trivia_rules_versions WHERE id = 'tournament.nightly@1';
    SELECT rules INTO r2 FROM public.trivia_rules_versions WHERE id = 'tournament.nightly@2';
    IF r2 IS NULL OR r2 #>> '{entry,fee}' <> '100'
       OR (r2 - 'provisional_note') #- '{entry,fee}' <> (r1 - 'provisional_note') #- '{entry,fee}'
       OR r2 ->> 'provisional_note' NOT LIKE 'Owner direction 2026-11-29%' THEN
        RAISE EXCEPTION 'rules @2 is not @1 with only the entry fee changed';
    END IF;
END
$rules$;

SELECT public.trivia_rules_set_current(
    'tournament.nightly', 'tournament.nightly@2',
    'Owner direction 2026-11-29 (Dan): Nightly Trivia entry is 100 Diamonds');

CREATE OR REPLACE FUNCTION public.trivia_rules_snapshot_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_key text; v_id text; v record;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.rules_version_id IS DISTINCT FROM OLD.rules_version_id OR NEW.rules_sha256 IS DISTINCT FROM OLD.rules_sha256 THEN
      IF NOT (TG_TABLE_NAME = 'trivia_tournaments'
              AND COALESCE(current_setting('trivia.rules_reprice', true), '') = OLD.id::text
              AND EXISTS (SELECT 1 FROM public.trivia_rules_versions rv
                           WHERE rv.id = NEW.rules_version_id
                             AND rv.family = 'tournament'
                             AND rv.rules_sha256 = NEW.rules_sha256)) THEN
        RAISE EXCEPTION 'trivia rules snapshot on % is immutable', TG_TABLE_NAME USING ERRCODE = 'TL002';
      END IF;
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.rules_version_id IS NULL THEN
    IF TG_TABLE_NAME = 'trivia_sessions' THEN v_key := public.trivia_rules_key_for_mode(NEW.mode);
    ELSIF TG_TABLE_NAME = 'trivia_pvp_matches' THEN v_key := 'pvp.standard';
    ELSE
      NEW.rules_sha256 := NULL;
      RETURN NEW;
    END IF;
    SELECT c.rules_version_id INTO v_id FROM public.trivia_rules_current c WHERE c.rules_key = v_key;
    IF v_id IS NULL THEN
      NEW.rules_sha256 := NULL;
      RETURN NEW;
    END IF;
    NEW.rules_version_id := v_id;
  END IF;
  SELECT rv.rules_sha256, rv.family, rv.mode INTO v FROM public.trivia_rules_versions rv WHERE rv.id = NEW.rules_version_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'trivia rules snapshot % does not exist', NEW.rules_version_id USING ERRCODE = 'TL002';
  END IF;
  IF TG_TABLE_NAME = 'trivia_sessions' THEN
    IF v.mode IS DISTINCT FROM NEW.mode THEN
      RAISE EXCEPTION 'trivia rules snapshot % does not fit mode %', NEW.rules_version_id, NEW.mode USING ERRCODE = 'TL002';
    END IF;
  ELSIF TG_TABLE_NAME = 'trivia_pvp_matches' THEN
    IF v.family <> 'pvp' THEN
      RAISE EXCEPTION 'trivia rules snapshot % is not a PvP version', NEW.rules_version_id USING ERRCODE = 'TL002';
    END IF;
  ELSIF v.family <> 'tournament' THEN
    RAISE EXCEPTION 'trivia rules snapshot % is not a tournament version', NEW.rules_version_id USING ERRCODE = 'TL002';
  END IF;
  NEW.rules_sha256 := v.rules_sha256;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.trivia_tournament_v2_row_contract()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_ok boolean;
    v_reprice boolean := false;
BEGIN
    IF NEW.engine_version IS NULL THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'INSERT' THEN
        IF NEW.lifecycle_state NOT IN ('scheduled', 'registration') THEN
            RAISE EXCEPTION 'a nightly instance starts scheduled or in registration';
        END IF;
        IF NEW.schedule_kind = 'public_nightly' AND (
               NEW.schedule_timezone <> 'America/Chicago'
            OR NEW.scheduled_local_time <> time '20:00'
            OR NEW.start_time <> public.trivia_tournament_local_start_utc(
                   NEW.scheduled_local_date, NEW.schedule_timezone, NEW.scheduled_local_time)
            OR NEW.schedule_key <> 'nightly:' || NEW.schedule_timezone || ':' || NEW.scheduled_local_date::text) THEN
            RAISE EXCEPTION 'public nightly instance must start at 20:00 America/Chicago on its local date';
        END IF;
        IF NEW.schedule_kind <> 'public_nightly' AND NEW.schedule_key !~ ('^' || NEW.schedule_kind || ':') THEN
            RAISE EXCEPTION 'non-public instances use a %:<label> schedule key', NEW.schedule_kind;
        END IF;
    ELSE
        v_reprice := COALESCE(pg_catalog.current_setting('trivia.rules_reprice', true), '') = OLD.id::text
                     AND OLD.lifecycle_state IN ('scheduled', 'registration')
                     AND NEW.lifecycle_state IS NOT DISTINCT FROM OLD.lifecycle_state;
        IF NEW.schedule_kind IS DISTINCT FROM OLD.schedule_kind
           OR NEW.schedule_key IS DISTINCT FROM OLD.schedule_key
           OR NEW.scheduled_local_date IS DISTINCT FROM OLD.scheduled_local_date
           OR NEW.schedule_timezone IS DISTINCT FROM OLD.schedule_timezone
           OR NEW.scheduled_local_time IS DISTINCT FROM OLD.scheduled_local_time
           OR NEW.start_time IS DISTINCT FROM OLD.start_time
           OR NEW.end_time IS DISTINCT FROM OLD.end_time
           OR NEW.registration_opens_at IS DISTINCT FROM OLD.registration_opens_at
           OR NEW.registration_closes_at IS DISTINCT FROM OLD.registration_closes_at
           OR (NOT v_reprice AND NEW.rules_version_id IS DISTINCT FROM OLD.rules_version_id)
           OR (OLD.roster_snapshot_id IS NOT NULL AND NEW.roster_snapshot_id IS DISTINCT FROM OLD.roster_snapshot_id)
           OR (NOT v_reprice AND NEW.format_snapshot IS DISTINCT FROM OLD.format_snapshot)
           OR NEW.horse_target IS DISTINCT FROM OLD.horse_target
           OR NEW.seed_commitment IS DISTINCT FROM OLD.seed_commitment
           OR (NOT v_reprice AND NEW.entry_fee IS DISTINCT FROM OLD.entry_fee)
           OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
            RAISE EXCEPTION 'nightly instance schedule, rules and target are immutable once created';
        END IF;
        IF NEW.bracket_capacity IS DISTINCT FROM OLD.bracket_capacity
           AND NOT (OLD.bracket_capacity = 256 AND NEW.bracket_capacity = 512
                    AND OLD.lifecycle_state IN ('scheduled', 'registration', 'held')) THEN
            RAISE EXCEPTION 'bracket capacity may only expand 256 -> 512 before the bracket exists';
        END IF;
        IF NEW.horse_population_mode IS DISTINCT FROM OLD.horse_population_mode
           AND OLD.horse_population_mode <> 'pending' THEN
            RAISE EXCEPTION 'horse population mode is decided once';
        END IF;
        IF NEW.lifecycle_state IS DISTINCT FROM OLD.lifecycle_state THEN
            v_ok := CASE OLD.lifecycle_state
                WHEN 'scheduled'    THEN NEW.lifecycle_state IN ('registration', 'held', 'live', 'cancelled')
                WHEN 'registration' THEN NEW.lifecycle_state IN ('held', 'live', 'cancelled')
                WHEN 'held'         THEN NEW.lifecycle_state IN ('live', 'cancelled')
                WHEN 'live'         THEN NEW.lifecycle_state IN ('settling', 'cancelled')
                WHEN 'settling'     THEN NEW.lifecycle_state IN ('settled', 'cancelled')
                ELSE false
            END;
            IF NOT v_ok THEN
                RAISE EXCEPTION 'illegal nightly lifecycle transition % -> %',
                    OLD.lifecycle_state, NEW.lifecycle_state;
            END IF;
            NEW.lifecycle_changed_at := public.trivia_tournament_clock();
        ELSIF OLD.lifecycle_state IN ('settled', 'cancelled') THEN
            RAISE EXCEPTION 'terminal nightly instance is immutable';
        END IF;
    END IF;
    NEW.status := CASE NEW.lifecycle_state
        WHEN 'scheduled' THEN 'upcoming'
        WHEN 'registration' THEN 'registration'
        WHEN 'held' THEN 'registration'
        WHEN 'live' THEN 'active'
        WHEN 'settling' THEN 'active'
        WHEN 'settled' THEN 'completed'
        WHEN 'cancelled' THEN 'cancelled'
    END;
    NEW.max_players := NEW.bracket_capacity;
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.trivia_ledger_write_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_declared integer; v_reprice boolean := false;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'trivia ledger: % rows cannot be deleted', TG_TABLE_NAME USING ERRCODE = 'TL002';
  END IF;
  IF NOT public.trivia_ledger_writer_active() THEN
    RAISE EXCEPTION 'trivia ledger: % on % is only accepted from the ledger functions', TG_OP, TG_TABLE_NAME USING ERRCODE = 'TL002';
  END IF;
  IF TG_TABLE_NAME = 'trivia_ledger_lines' THEN
    IF NEW.journal_id::text IS DISTINCT FROM current_setting('trivia_ledger.open_journal', true) THEN
      RAISE EXCEPTION 'trivia ledger: lines may only be added to the journal being posted' USING ERRCODE = 'TL002';
    END IF;
    SELECT line_count INTO v_declared FROM public.trivia_ledger_journals WHERE id = NEW.journal_id;
    IF v_declared IS NULL OR NEW.line_no > v_declared THEN
      RAISE EXCEPTION 'trivia ledger: line % exceeds the declared line count of journal %', NEW.line_no, NEW.journal_id USING ERRCODE = 'TL002';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME = 'trivia_ledger_accounts' AND TG_OP = 'UPDATE' THEN
    IF NEW.account_code IS DISTINCT FROM OLD.account_code OR NEW.kind IS DISTINCT FROM OLD.kind
       OR NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.subject_id IS DISTINCT FROM OLD.subject_id
       OR NEW.tracks_balance IS DISTINCT FROM OLD.tracks_balance OR NEW.min_balance IS DISTINCT FROM OLD.min_balance
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
       OR (OLD.state = 'closed' AND (NEW.state <> 'closed' OR NEW.balance <> OLD.balance
                                     OR NEW.closed_at IS DISTINCT FROM OLD.closed_at)) THEN
      RAISE EXCEPTION 'trivia ledger: account % identity is immutable and a closed account stays closed', OLD.account_code USING ERRCODE = 'TL002';
    END IF;
  END IF;
  IF TG_TABLE_NAME = 'trivia_settlements' AND TG_OP = 'UPDATE' THEN
    IF NEW.rules_version_id IS DISTINCT FROM OLD.rules_version_id THEN
      v_reprice := OLD.subject_type = 'tournament'
                   AND COALESCE(current_setting('trivia.rules_reprice', true), '') = OLD.subject_id::text
                   AND OLD.state = 'open' AND NEW.state = 'open'
                   AND OLD.held_total = 0 AND OLD.subsidy_total = 0 AND OLD.released_total = 0
                   AND NEW.held_total = 0 AND NEW.subsidy_total = 0 AND NEW.released_total = 0
                   AND NOT EXISTS (SELECT 1 FROM public.trivia_settlement_participants sp WHERE sp.settlement_id = OLD.id)
                   AND EXISTS (SELECT 1 FROM public.trivia_rules_versions rv
                                WHERE rv.id = NEW.rules_version_id AND rv.family = 'tournament');
    END IF;
    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.subject_type IS DISTINCT FROM OLD.subject_type
       OR NEW.subject_id IS DISTINCT FROM OLD.subject_id OR NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key
       OR (NEW.rules_version_id IS DISTINCT FROM OLD.rules_version_id AND NOT v_reprice)
       OR NEW.escrow_account_code IS DISTINCT FROM OLD.escrow_account_code OR NEW.opened_at IS DISTINCT FROM OLD.opened_at
       OR (OLD.gross_pool IS NOT NULL AND NEW.gross_pool IS DISTINCT FROM OLD.gross_pool)
       OR (OLD.locked_at IS NOT NULL AND NEW.locked_at IS DISTINCT FROM OLD.locked_at)
       OR OLD.state IN ('settled', 'refunded', 'voided')
       OR NOT ((OLD.state = NEW.state)
               OR (OLD.state = 'open' AND NEW.state IN ('locked', 'refunded', 'voided'))
               OR (OLD.state = 'locked' AND NEW.state IN ('settled', 'refunded', 'voided')))
       OR (OLD.state <> 'open' AND (NEW.held_total <> OLD.held_total OR NEW.subsidy_total <> OLD.subsidy_total
                                    OR NEW.released_total <> OLD.released_total)) THEN
      RAISE EXCEPTION 'trivia ledger: settlement % transition %->% or field change refused', OLD.id, OLD.state, NEW.state USING ERRCODE = 'TL002';
    END IF;
  END IF;
  IF TG_TABLE_NAME = 'trivia_settlement_participants' AND TG_OP = 'UPDATE' THEN
    IF NEW.settlement_id IS DISTINCT FROM OLD.settlement_id OR NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.participant_kind IS DISTINCT FROM OLD.participant_kind OR NEW.funding_source IS DISTINCT FROM OLD.funding_source
       OR NEW.entry_amount IS DISTINCT FROM OLD.entry_amount OR NEW.hold_journal_id IS DISTINCT FROM OLD.hold_journal_id
       OR NEW.hold_reference IS DISTINCT FROM OLD.hold_reference OR NEW.created_at IS DISTINCT FROM OLD.created_at
       OR OLD.state <> 'held' THEN
      RAISE EXCEPTION 'trivia ledger: participant % in settlement % is final or its entry is immutable', OLD.user_id, OLD.settlement_id USING ERRCODE = 'TL002';
    END IF;
    NEW.updated_at := clock_timestamp();
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.trivia_tournament_reprice_unopened_v1(p_tournament_id uuid, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    t public.trivia_tournaments%ROWTYPE;
    s public.trivia_settlements%ROWTYPE;
    v_now timestamptz := public.trivia_tournament_clock();
    v_rules jsonb;
    v_to text;
    v_sha text;
    v_format jsonb;
    v_fee integer;
    v_writer text;
BEGIN
    IF p_reason IS NULL OR length(btrim(p_reason)) < 8 THEN
        RETURN jsonb_build_object('success', false, 'error', 'reason_required');
    END IF;
    v_rules := public.trivia_tournament_rules_load();
    v_to := v_rules ->> 'rules_version_id';

    SELECT * INTO t FROM public.trivia_tournaments WHERE id = p_tournament_id FOR UPDATE;
    IF NOT FOUND OR t.engine_version IS NULL OR t.schedule_kind IS DISTINCT FROM 'public_nightly' THEN
        RETURN jsonb_build_object('success', false, 'error', 'tournament_not_found');
    END IF;
    IF t.rules_version_id = v_to THEN
        RETURN jsonb_build_object('success', true, 'repriced', false, 'reason', 'already_current',
                                  'rules_version_id', v_to, 'entry_fee', t.entry_fee);
    END IF;
    IF t.lifecycle_state NOT IN ('scheduled', 'registration') THEN
        RETURN jsonb_build_object('success', false, 'error', 'not_unopened', 'state', t.lifecycle_state);
    END IF;
    IF t.start_time <= v_now + make_interval(
           secs => COALESCE((t.format_snapshot ->> 'population_plan_before_seconds')::integer, 3000) + 300) THEN
        RETURN jsonb_build_object('success', false, 'error', 'too_close_to_start');
    END IF;
    IF t.current_players <> 0
       OR EXISTS (SELECT 1 FROM public.trivia_tournament_entrants e WHERE e.tournament_id = t.id)
       OR EXISTS (SELECT 1 FROM public.trivia_tournament_horse_schedule h WHERE h.tournament_id = t.id) THEN
        RETURN jsonb_build_object('success', false, 'error', 'has_entrants');
    END IF;
    SELECT * INTO s FROM public.trivia_settlements
     WHERE subject_type = 'tournament' AND subject_id = t.id FOR UPDATE;
    IF NOT FOUND OR s.state <> 'open' OR s.held_total <> 0 OR s.subsidy_total <> 0 OR s.released_total <> 0
       OR EXISTS (SELECT 1 FROM public.trivia_settlement_participants sp WHERE sp.settlement_id = s.id) THEN
        RETURN jsonb_build_object('success', false, 'error', 'settlement_not_clean');
    END IF;

    SELECT rv.rules_sha256 INTO v_sha FROM public.trivia_rules_versions rv
     WHERE rv.id = v_to AND rv.family = 'tournament' AND rv.rules_key = 'tournament.nightly';
    IF v_sha IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'rules_unavailable');
    END IF;
    v_format := t.format_snapshot || (v_rules -> 'format');
    v_fee := (v_format ->> 'entry_fee')::integer;

    PERFORM public.trivia_tournament_engine_begin();
    PERFORM pg_catalog.set_config('trivia.rules_reprice', t.id::text, true);
    UPDATE public.trivia_tournaments
       SET rules_version_id = v_to, rules_sha256 = v_sha, format_snapshot = v_format, entry_fee = v_fee
     WHERE id = t.id;

    v_writer := COALESCE(pg_catalog.current_setting('trivia_ledger.writer', true), '');
    PERFORM pg_catalog.set_config('trivia_ledger.writer', 'on', true);
    UPDATE public.trivia_settlements SET rules_version_id = v_to WHERE id = s.id;
    INSERT INTO public.trivia_settlement_events (settlement_id, event, from_state, to_state, detail)
    VALUES (s.id, 'rules_repriced', s.state, s.state,
            jsonb_build_object('from_rules', s.rules_version_id, 'to_rules', v_to,
                               'from_fee', t.entry_fee, 'to_fee', v_fee, 'reason', left(p_reason, 200)));
    PERFORM pg_catalog.set_config('trivia_ledger.writer', v_writer, true);
    PERFORM pg_catalog.set_config('trivia.rules_reprice', '', true);

    PERFORM public.trivia_tournament_event(t.id, 'rules_repriced',
        jsonb_build_object('from_rules', t.rules_version_id, 'to_rules', v_to,
                           'from_fee', t.entry_fee, 'to_fee', v_fee, 'reason', left(p_reason, 200)));
    RETURN jsonb_build_object('success', true, 'repriced', true, 'tournament_id', t.id,
                              'from_rules', t.rules_version_id, 'rules_version_id', v_to,
                              'from_fee', t.entry_fee, 'entry_fee', v_fee);
END;
$function$;

REVOKE ALL ON FUNCTION public.trivia_tournament_reprice_unopened_v1(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_tournament_reprice_unopened_v1(uuid, text) TO postgres, service_role;

DO $reprice$
DECLARE x record; r jsonb;
BEGIN
    FOR x IN SELECT id FROM public.trivia_tournaments
              WHERE schedule_kind = 'public_nightly'
                AND lifecycle_state IN ('scheduled', 'registration')
                AND rules_version_id IS DISTINCT FROM 'tournament.nightly@2'
              ORDER BY start_time LOOP
        r := public.trivia_tournament_reprice_unopened_v1(x.id,
                 'Owner direction 2026-11-29 (Dan): Nightly Trivia entry is 100 Diamonds');
        IF COALESCE((r ->> 'success')::boolean, false) IS NOT TRUE THEN
            IF r ->> 'error' IN ('too_close_to_start', 'has_entrants') THEN
                RAISE NOTICE 'reprice skipped for % (%): it keeps its published entry', x.id, r ->> 'error';
            ELSE
                RAISE EXCEPTION 'reprice refused for %: %', x.id, r;
            END IF;
        END IF;
    END LOOP;
END
$reprice$;

SELECT public.trivia_ledger_set_config('treasury_daily_subsidy_ceiling', 150000,
    'Owner direction 2026-11-29: 100-diamond nightly entry (256 x 100 horse fill) plus daily 1v1 Smarter Horse seats');
SELECT public.trivia_ledger_set_config('treasury_exposure_ceiling', 150000,
    'Owner direction 2026-11-29: 100-diamond nightly entry (25,600 held during the event) plus concurrent 1v1 seats');
SELECT public.trivia_ledger_set_config('treasury_warning_level', 35000,
    'Warn well before the 25,000 1v1 Smarter Horse reserve that trivia_competitive_release_required_v1 enforces');

CREATE OR REPLACE FUNCTION public.trivia_treasury_mint_to_reserve_v1(p_reason text, p_upcoming bigint DEFAULT 0)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    c_low_water constant bigint := 60000;   -- covers a 25,600 nightly hold + the 25,000 1v1 reserve
    c_target constant bigint := 100000;
    v_balance bigint;
    v_amount bigint;
    v_key text;
    v_res jsonb;
BEGIN
    PERFORM public.trivia_ledger_ensure_account('treasury:trivia');
    SELECT balance INTO v_balance FROM public.trivia_ledger_accounts
     WHERE account_code = 'treasury:trivia' FOR UPDATE;
    IF v_balance - GREATEST(COALESCE(p_upcoming, 0), 0) >= c_low_water THEN
        RETURN jsonb_build_object('success', true, 'minted', 0, 'balance', v_balance);
    END IF;
    v_amount := c_target + GREATEST(COALESCE(p_upcoming, 0), 0) - v_balance;
    v_key := 'trivia-mint-reserve:'
             || to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYYMMDD"T"HH24MISSUS')
             || ':' || txid_current()::text;
    v_res := public.trivia_ledger_treasury_fund(v_key, v_amount::integer, 'platform_issuance',
        jsonb_build_object(
            'approved_by', 'Owner direction 2026-11-29 (Dan): World Hub game diamonds come from the Mint',
            'reason', left(COALESCE(NULLIF(btrim(p_reason), ''), 'automatic treasury reserve'), 300),
            'evidence', 'trivia_treasury_mint_to_reserve_v1: treasury ' || v_balance::text
                        || ' below low-water ' || c_low_water::text || '; minted to ' || c_target::text));
    RETURN v_res || jsonb_build_object(
        'minted', CASE WHEN COALESCE((v_res ->> 'success')::boolean, false) THEN v_amount ELSE 0 END,
        'balance_before', v_balance);
END;
$function$;

REVOKE ALL ON FUNCTION public.trivia_treasury_mint_to_reserve_v1(text, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_treasury_mint_to_reserve_v1(text, bigint) TO postgres, service_role;

CREATE OR REPLACE FUNCTION public.trivia_ledger_treasury_guard(p_amount bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE t public.trivia_ledger_accounts%ROWTYPE; v_floor bigint; v_daily bigint; v_exposure bigint; v_today bigint; v_open bigint;
  v_day_start timestamptz := (date_trunc('day', now() AT TIME ZONE 'America/Chicago')) AT TIME ZONE 'America/Chicago';
BEGIN
  PERFORM public.trivia_ledger_ensure_account('treasury:trivia');
  SELECT * INTO t FROM public.trivia_ledger_accounts WHERE account_code = 'treasury:trivia' FOR UPDATE;
  IF t.balance - p_amount < 60000 THEN
    PERFORM public.trivia_treasury_mint_to_reserve_v1('automatic top-up before a Smarter Horse seat subsidy', p_amount);
    SELECT * INTO t FROM public.trivia_ledger_accounts WHERE account_code = 'treasury:trivia' FOR UPDATE;
  END IF;
  v_floor := public.trivia_ledger_config_value('treasury_floor');
  v_daily := public.trivia_ledger_config_value('treasury_daily_subsidy_ceiling');
  v_exposure := public.trivia_ledger_config_value('treasury_exposure_ceiling');
  IF t.balance - p_amount < v_floor THEN
    PERFORM public.trivia_ledger_raise(CASE WHEN t.balance <= v_floor THEN 'treasury_unfunded' ELSE 'treasury_floor' END,
      jsonb_build_object('balance', t.balance, 'floor', v_floor, 'amount', p_amount));
  END IF;
  SELECT COALESCE(sum(-l.amount), 0) INTO v_today FROM public.trivia_ledger_lines l
   WHERE l.account_code = 'treasury:trivia' AND l.amount < 0 AND l.created_at >= v_day_start;
  IF v_today + p_amount > v_daily THEN
    PERFORM public.trivia_ledger_raise('treasury_daily_ceiling', jsonb_build_object('today', v_today, 'ceiling', v_daily, 'amount', p_amount));
  END IF;
  SELECT COALESCE(sum(p.entry_amount), 0) INTO v_open FROM public.trivia_settlement_participants p
    JOIN public.trivia_settlements s ON s.id = p.settlement_id
   WHERE p.funding_source = 'treasury' AND p.state = 'held' AND s.state IN ('open', 'locked');
  IF v_open + p_amount > v_exposure THEN
    PERFORM public.trivia_ledger_raise('treasury_exposure_ceiling', jsonb_build_object('exposure', v_open, 'ceiling', v_exposure, 'amount', p_amount));
  END IF;
END $function$;

DO $mint$
DECLARE r jsonb; v_before bigint; v_issuance_before bigint;
BEGIN
    SELECT balance INTO v_before FROM public.trivia_ledger_accounts WHERE account_code = 'treasury:trivia';
    SELECT balance INTO v_issuance_before FROM public.trivia_ledger_accounts WHERE account_code = 'issuance:treasury_funding';
    r := public.trivia_treasury_mint_to_reserve_v1(
        'Restore the 1v1 Smarter Horse reserve (treasury fell to 24,160 from nightly horse rake) and fund the 100-diamond nightly field');
    IF COALESCE((r ->> 'success')::boolean, false) IS NOT TRUE THEN
        RAISE EXCEPTION 'mint to reserve failed: %', r;
    END IF;
    IF v_before < 60000 AND (
           (SELECT balance FROM public.trivia_ledger_accounts WHERE account_code = 'treasury:trivia') <> 100000
        OR (SELECT balance FROM public.trivia_ledger_accounts WHERE account_code = 'issuance:treasury_funding')
               <> v_issuance_before - (100000 - v_before)) THEN
        RAISE EXCEPTION 'mint proof failed: %', r;
    END IF;
    IF EXISTS (SELECT 1 FROM public.trivia_ledger_lines l
                 JOIN public.trivia_ledger_journals j ON j.id = l.journal_id
                WHERE j.id = NULLIF(r ->> 'journal_id', '')::uuid
                  AND (l.user_id IS NOT NULL OR l.account_kind = 'player_wallet')) THEN
        RAISE EXCEPTION 'mint proof failed: a player wallet leg';
    END IF;
END
$mint$;

CREATE OR REPLACE FUNCTION public.trivia_tournament_recycle_horse_rake_v1()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_amount bigint;
    v_res jsonb;
BEGIN
    SELECT COALESCE(sum(e.rake_amount), 0) INTO v_amount
      FROM public.trivia_tournament_entrants e
     WHERE e.tournament_id = NEW.id AND e.in_field AND e.funding_source = 'house_treasury';
    BEGIN
        IF v_amount <= 0 THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'no_horse_rake';
        END IF;
        v_res := public.trivia_ledger_treasury_fund(
            'trivia_horse_rake_recycle_' || NEW.id::text, v_amount::integer, 'house_revenue',
            jsonb_build_object(
                'approved_by', 'Owner direction 2026-11-29 (Dan) via Claude',
                'reason', 'Return rake taken on house-funded Smarter Horse entries to the Trivia treasury so the nightly event never drains the 1v1 Smarter Horse reserve',
                'evidence', 'migration trivia_nightly_100_entry_mint_and_3_minute_push; settled instance ' || NEW.id::text
                            || '; sum(rake_amount) of in-field house_treasury entrants',
                'tournament_id', NEW.id),
            'house:rake:tournament');
        IF COALESCE((v_res ->> 'success')::boolean, false) THEN
            PERFORM public.trivia_tournament_event(NEW.id, 'horse_rake_recycled',
                jsonb_build_object('amount', v_amount, 'journal_id', v_res ->> 'journal_id'));
        ELSE
            PERFORM public.trivia_tournament_event(NEW.id, 'horse_rake_recycle_failed',
                jsonb_build_object('amount', v_amount, 'error', COALESCE(v_res ->> 'error', 'unknown')));
        END IF;
    EXCEPTION WHEN OTHERS THEN
        IF SQLERRM <> 'no_horse_rake' THEN
            RAISE WARNING 'trivia horse rake recycle skipped for %: % %', NEW.id, SQLSTATE, SQLERRM;
        END IF;
    END;
    BEGIN
        PERFORM public.trivia_treasury_mint_to_reserve_v1('automatic top-up after nightly settlement ' || NEW.id::text);
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'trivia treasury mint after settlement skipped for %: % %', NEW.id, SQLSTATE, SQLERRM;
    END;
    RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public.trivia_tournament_recycle_horse_rake_v1() FROM PUBLIC, anon, authenticated;

DO $postflight$
BEGIN
    IF (public.trivia_tournament_rules_load() -> 'format' ->> 'entry_fee') <> '100'
       OR (public.trivia_tournament_rules_load() ->> 'rules_version_id') <> 'tournament.nightly@2' THEN
        RAISE EXCEPTION 'post-flight failed: current nightly rules are not @2 / 100';
    END IF;
    IF EXISTS (SELECT 1 FROM public.trivia_tournaments t
                WHERE t.schedule_kind = 'public_nightly'
                  AND t.lifecycle_state IN ('scheduled', 'registration')
                  AND t.current_players = 0
                  AND t.start_time > public.trivia_tournament_clock() + interval '55 minutes'
                  AND (t.rules_version_id <> 'tournament.nightly@2' OR t.entry_fee <> 100
                       OR (t.format_snapshot ->> 'entry_fee') <> '100'
                       OR t.rules_sha256 IS DISTINCT FROM (SELECT rules_sha256 FROM public.trivia_rules_versions WHERE id = 'tournament.nightly@2')
                       OR NOT EXISTS (SELECT 1 FROM public.trivia_settlements s
                                       WHERE s.subject_type = 'tournament' AND s.subject_id = t.id
                                         AND s.rules_version_id = 'tournament.nightly@2' AND s.state = 'open'))) THEN
        RAISE EXCEPTION 'post-flight failed: an unopened nightly instance is not re-priced end to end';
    END IF;
    IF (SELECT count(*) FROM public.trivia_tournaments
         WHERE schedule_kind = 'public_nightly' AND lifecycle_state IN ('scheduled', 'registration')) < 7 THEN
        RAISE EXCEPTION 'post-flight failed: fewer than seven upcoming nightly instances';
    END IF;
    IF public.trivia_ledger_config_value('treasury_daily_subsidy_ceiling') < 150000
       OR public.trivia_ledger_config_value('treasury_exposure_ceiling') < 150000 THEN
        RAISE EXCEPTION 'post-flight failed: ceilings';
    END IF;
    IF public.trivia_competitive_treasury_available_v1() < 50600 THEN
        RAISE EXCEPTION 'post-flight failed: treasury cannot cover the nightly hold and the 1v1 reserve';
    END IF;
    IF (SELECT balance FROM public.trivia_ledger_accounts WHERE account_code = 'treasury:trivia') < 60000 THEN
        RAISE EXCEPTION 'post-flight failed: treasury below the Mint low-water mark';
    END IF;
    PERFORM public.trivia_competitive_release_required_v1('pvp_horses');
    PERFORM public.trivia_competitive_release_required_v1('tournament_horses');
    IF EXISTS (SELECT 1 FROM public.trivia_tournaments
                WHERE schedule_kind = 'public_nightly' AND lifecycle_state = 'settled'
                  AND rules_version_id <> 'tournament.nightly@1') THEN
        RAISE EXCEPTION 'post-flight failed: settled history was touched';
    END IF;
END
$postflight$;

DO $preflight$
BEGIN
    IF md5(pg_catalog.pg_get_functiondef('public.trivia_dispatch_nightly_reminders_v1(uuid,integer)'::regprocedure))
           IS DISTINCT FROM 'aebf0691869a98994ed5a870310100e8' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_dispatch_nightly_reminders_v1 changed since this migration was written';
    END IF;
    IF to_regclass('public.push_outbox') IS NULL OR to_regclass('public.push_subscriptions') IS NULL
       OR to_regclass('public.trivia_nightly_reminders') IS NULL
       OR to_regclass('public.trivia_tournament_events') IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: required relations missing';
    END IF;
END
$preflight$;

CREATE OR REPLACE FUNCTION public.trivia_dispatch_nightly_reminders_v1(
    p_tournament_id uuid DEFAULT NULL,
    p_window_minutes integer DEFAULT 20
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_window_minutes integer := LEAST(3, GREATEST(1, COALESCE(p_window_minutes, 3)));
    v_now timestamptz := now();
    v_tournament public.trivia_tournaments%ROWTYPE;
    v_has_notifications boolean := pg_catalog.to_regclass('public.notifications') IS NOT NULL;
    v_has_push_outbox boolean := pg_catalog.to_regclass('public.push_outbox') IS NOT NULL;
    v_has_push_subscriptions boolean := pg_catalog.to_regclass('public.push_subscriptions') IS NOT NULL;
    v_dispatched integer := 0;
    v_in_app_created integer := 0;
    v_push_handoff_count integer := 0;
    v_push_skipped_no_sub integer := 0;
    v_push_skipped_channel integer := 0;
    v_push_skipped_duplicate integer := 0;
    v_push_skipped_unconfigured integer := 0;
    v_push_skipped_no_profile integer := 0;
    v_push_outbox_status text := 'none_pending';
    v_auto_enrolled integer := 0;
    v_row record;
    v_title text := 'Nightly Trivia Starts In 3 Minutes';
    v_message text;
    v_url text;
    v_payload jsonb;
    v_has_profile boolean;
    v_wants_push boolean;
    v_push_tag text;
    v_notification_id uuid;
    v_existing_outbox_id uuid;
    v_row_push_id uuid;
    v_row_push_status text;
    v_row_push_handed_off_at timestamptz;
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' AND current_user <> 'postgres' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;

    IF p_tournament_id IS NOT NULL THEN
        SELECT *
          INTO v_tournament
          FROM public.trivia_tournaments
         WHERE id = p_tournament_id
           AND schedule_kind = 'public_nightly';

        IF NOT FOUND THEN
            RETURN jsonb_build_object(
                'success', true,
                'tournament_id', p_tournament_id,
                'dispatched_count', 0,
                'in_app_notifications_created', 0,
                'push_handoff_count', 0,
                'push_outbox_status', 'skipped',
                'physical_device_receipt_confirmed', false,
                'skipped_reason', 'tournament_not_found'
            );
        END IF;

        IF COALESCE(v_tournament.lifecycle_state, '') NOT IN ('scheduled', 'registration', 'held') THEN
            RETURN jsonb_build_object(
                'success', true,
                'tournament_id', v_tournament.id,
                'dispatched_count', 0,
                'in_app_notifications_created', 0,
                'push_handoff_count', 0,
                'push_outbox_status', 'skipped',
                'physical_device_receipt_confirmed', false,
                'skipped_reason', 'tournament_not_upcoming'
            );
        END IF;

        IF v_tournament.start_time > v_now + pg_catalog.make_interval(mins => v_window_minutes) THEN
            RETURN jsonb_build_object(
                'success', true,
                'tournament_id', v_tournament.id,
                'dispatched_count', 0,
                'in_app_notifications_created', 0,
                'push_handoff_count', 0,
                'push_outbox_status', 'skipped',
                'physical_device_receipt_confirmed', false,
                'skipped_reason', 'outside_dispatch_window'
            );
        END IF;

        IF v_tournament.start_time < v_now - interval '5 minutes' THEN
            RETURN jsonb_build_object(
                'success', true,
                'tournament_id', v_tournament.id,
                'dispatched_count', 0,
                'in_app_notifications_created', 0,
                'push_handoff_count', 0,
                'push_outbox_status', 'skipped',
                'physical_device_receipt_confirmed', false,
                'skipped_reason', 'tournament_already_started'
            );
        END IF;
    ELSE
        SELECT *
          INTO v_tournament
          FROM public.trivia_tournaments
         WHERE schedule_kind = 'public_nightly'
           AND lifecycle_state IN ('scheduled', 'registration', 'held')
           AND start_time >= v_now - interval '5 minutes'
           AND start_time <= v_now + pg_catalog.make_interval(mins => v_window_minutes)
         ORDER BY start_time ASC
         LIMIT 1;

        IF NOT FOUND THEN
            RETURN jsonb_build_object(
                'success', true,
                'tournament_id', NULL,
                'dispatched_count', 0,
                'in_app_notifications_created', 0,
                'push_handoff_count', 0,
                'push_outbox_status', 'skipped',
                'physical_device_receipt_confirmed', false,
                'skipped_reason', 'no_tournament_in_window'
            );
        END IF;
    END IF;

    v_url := '/hub/trivia/tournaments?tournamentId=' || v_tournament.id::text;
    v_message := pg_catalog.format(
        '%s starts at 8:00 PM CT. Open it now and your Round 1 questions load automatically.',
        COALESCE(NULLIF(pg_catalog.btrim(v_tournament.name), ''), 'Tonight at 8 - Trivia Nightly')
    );

    WITH enrolled AS (
        INSERT INTO public.trivia_nightly_reminders (user_id, tournament_id, scheduled_local_date, channel, opted_in_at)
        SELECT e.participant_id, v_tournament.id, v_tournament.scheduled_local_date, 'in_app_push', v_now
          FROM public.trivia_tournament_entrants AS e
         WHERE e.tournament_id = v_tournament.id
           AND e.participant_kind = 'human'
           AND e.entry_state = 'entered'
           AND EXISTS (SELECT 1 FROM auth.users AS u WHERE u.id = e.participant_id)
        ON CONFLICT (user_id, tournament_id) DO NOTHING
        RETURNING 1
    )
    SELECT count(*) INTO v_auto_enrolled FROM enrolled;

    FOR v_row IN
        WITH claimed AS (
            SELECT r.id, r.user_id, r.channel
              FROM public.trivia_nightly_reminders AS r
             WHERE r.tournament_id = v_tournament.id
               AND r.notified_at IS NULL
             ORDER BY r.opted_in_at ASC, r.id ASC
               FOR UPDATE SKIP LOCKED
        ),
        stamped AS (
            UPDATE public.trivia_nightly_reminders AS target
               SET notified_at = v_now
              FROM claimed
             WHERE target.id = claimed.id
         RETURNING target.id, target.user_id, target.channel
        )
        SELECT id, user_id, channel
          FROM stamped
    LOOP
        v_dispatched := v_dispatched + 1;
        v_notification_id := NULL;
        v_existing_outbox_id := NULL;
        v_row_push_id := NULL;
        v_row_push_status := 'skipped_unconfigured';
        v_row_push_handed_off_at := NULL;
        v_wants_push := COALESCE(v_row.channel, 'in_app_push') IN ('in_app_push', 'web_push');
        v_push_tag := 'trivia_nightly_reminder:' || v_tournament.id::text || ':' || v_row.user_id::text;
        v_has_profile := EXISTS (SELECT 1 FROM public.profiles AS p WHERE p.id = v_row.user_id);

        IF v_has_notifications AND v_has_profile THEN
            v_payload := jsonb_build_object(
                'tournament_id', v_tournament.id,
                'tournament_name', v_tournament.name,
                'start_time', v_tournament.start_time,
                'scheduled_local_date', v_tournament.scheduled_local_date,
                'reminder_id', v_row.id,
                'channel', v_row.channel,
                'push_tag', v_push_tag,
                'source', 'trivia_dispatch_nightly_reminders_v1',
                '_push', CASE WHEN v_wants_push THEN 'outbox_rpc' ELSE 'none' END
            );

            INSERT INTO public.notifications (
                user_id,
                type,
                title,
                message,
                action_url,
                link,
                data,
                metadata,
                read,
                is_read
            ) VALUES (
                v_row.user_id,
                'trivia_nightly_reminder',
                v_title,
                v_message,
                v_url,
                v_url,
                v_payload,
                v_payload,
                false,
                false
            )
            RETURNING id INTO v_notification_id;
            v_in_app_created := v_in_app_created + 1;
        END IF;

        IF NOT v_has_profile THEN
            v_row_push_status := 'skipped_no_profile';
            v_push_skipped_no_profile := v_push_skipped_no_profile + 1;
        ELSIF NOT v_wants_push THEN
            v_row_push_status := 'skipped_channel';
            v_push_skipped_channel := v_push_skipped_channel + 1;
        ELSIF NOT v_has_push_outbox THEN
            v_row_push_status := 'skipped_unconfigured';
            v_push_skipped_unconfigured := v_push_skipped_unconfigured + 1;
        ELSE
            SELECT o.id
              INTO v_existing_outbox_id
              FROM public.push_outbox AS o
             WHERE o.recipient_user_id = v_row.user_id
               AND o.event = 'trivia_nightly_reminder'
               AND o.tag = v_push_tag
             ORDER BY o.created_at DESC
             LIMIT 1;

            IF v_existing_outbox_id IS NOT NULL THEN
                v_row_push_id := v_existing_outbox_id;
                v_row_push_status := 'skipped_duplicate';
                v_push_skipped_duplicate := v_push_skipped_duplicate + 1;
            ELSIF EXISTS (
                SELECT 1
                  FROM public.trivia_nightly_reminder_push_receipts AS pr
                 WHERE pr.user_id = v_row.user_id
                   AND pr.tournament_id = v_tournament.id
                   AND pr.push_outbox_status = 'enqueued'
            ) THEN
                SELECT pr.push_outbox_id
                  INTO v_row_push_id
                  FROM public.trivia_nightly_reminder_push_receipts AS pr
                 WHERE pr.user_id = v_row.user_id
                   AND pr.tournament_id = v_tournament.id
                 LIMIT 1;
                v_row_push_status := 'skipped_duplicate';
                v_push_skipped_duplicate := v_push_skipped_duplicate + 1;
            ELSIF v_has_push_subscriptions
                  AND NOT EXISTS (
                      SELECT 1
                        FROM public.push_subscriptions AS s
                       WHERE s.user_id = v_row.user_id
                         AND s.is_active = true
                  ) THEN
                v_row_push_status := 'skipped_no_subscription';
                v_push_skipped_no_sub := v_push_skipped_no_sub + 1;
            ELSE
                INSERT INTO public.push_outbox (
                    recipient_user_id,
                    title,
                    body,
                    url,
                    event,
                    tag,
                    status,
                    related_entity_id
                ) VALUES (
                    v_row.user_id,
                    pg_catalog.left(v_title, 120),
                    pg_catalog.left(v_message, 500),
                    v_url,
                    'trivia_nightly_reminder',
                    v_push_tag,
                    'pending',
                    COALESCE(v_notification_id, v_row.id)
                )
                RETURNING id INTO v_row_push_id;

                v_row_push_status := 'enqueued';
                v_row_push_handed_off_at := v_now;
                v_push_handoff_count := v_push_handoff_count + 1;
            END IF;
        END IF;

        INSERT INTO public.trivia_nightly_reminder_push_receipts (
            reminder_id,
            user_id,
            tournament_id,
            channel,
            push_tag,
            push_outbox_id,
            push_outbox_status,
            handed_off_at
        ) VALUES (
            v_row.id,
            v_row.user_id,
            v_tournament.id,
            COALESCE(v_row.channel, 'in_app_push'),
            v_push_tag,
            v_row_push_id,
            v_row_push_status,
            v_row_push_handed_off_at
        )
        ON CONFLICT (user_id, tournament_id) DO NOTHING;
    END LOOP;

    IF v_dispatched = 0 THEN
        v_push_outbox_status := 'none_pending';
    ELSIF v_push_handoff_count = v_dispatched THEN
        v_push_outbox_status := 'enqueued';
    ELSIF v_push_handoff_count > 0 THEN
        v_push_outbox_status := 'partial_enqueued';
    ELSIF v_push_skipped_no_sub > 0 THEN
        v_push_outbox_status := 'skipped_no_subscription';
    ELSIF v_push_skipped_channel > 0 THEN
        v_push_outbox_status := 'skipped_channel';
    ELSIF v_push_skipped_duplicate > 0 THEN
        v_push_outbox_status := 'skipped_duplicate';
    ELSIF v_push_skipped_no_profile > 0 THEN
        v_push_outbox_status := 'skipped_no_profile';
    ELSE
        v_push_outbox_status := 'skipped_unconfigured';
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'tournament_id', v_tournament.id,
        'tournament_name', v_tournament.name,
        'start_time', v_tournament.start_time,
        'reminder_lead_minutes', v_window_minutes,
        'entrants_auto_enrolled', v_auto_enrolled,
        'dispatched_count', v_dispatched,
        'in_app_notifications_created', v_in_app_created,
        'push_handoff_count', v_push_handoff_count,
        'push_outbox_status', v_push_outbox_status,
        'push_outbox_counts', jsonb_build_object(
            'enqueued', v_push_handoff_count,
            'skipped_no_subscription', v_push_skipped_no_sub,
            'skipped_channel', v_push_skipped_channel,
            'skipped_duplicate', v_push_skipped_duplicate,
            'skipped_unconfigured', v_push_skipped_unconfigured,
            'skipped_no_profile', v_push_skipped_no_profile
        ),
        'physical_device_receipt_confirmed', false,
        'skipped_reason', CASE WHEN v_dispatched = 0 THEN 'no_pending_reminders' ELSE NULL END
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.trivia_dispatch_nightly_reminders_v1(uuid, integer)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_dispatch_nightly_reminders_v1(uuid, integer)
    TO postgres, service_role;

CREATE OR REPLACE FUNCTION public.trivia_tournament_round_live_push_v1()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    t record;
    x record;
    v_tag text;
    v_title text;
    v_body text;
    v_url text;
    v_opens timestamptz;
    v_final boolean;
BEGIN
    IF NEW.event_type IS DISTINCT FROM 'round_opened' OR NEW.round_number IS NULL THEN
        RETURN NULL;
    END IF;
    BEGIN
        SELECT tt.id, tt.name, tt.schedule_kind, tt.total_rounds
          INTO t
          FROM public.trivia_tournaments AS tt
         WHERE tt.id = NEW.tournament_id;
        IF NOT FOUND OR t.schedule_kind IS DISTINCT FROM 'public_nightly' THEN
            RETURN NULL;
        END IF;
        v_opens := NULLIF(NEW.payload ->> 'opens_at', '')::timestamptz;
        v_final := t.total_rounds IS NOT NULL AND NEW.round_number = t.total_rounds;
        v_url := '/hub/trivia/tournaments?tournamentId=' || t.id::text;
        v_title := CASE WHEN v_final THEN 'Nightly Trivia Final Is Live'
                        ELSE 'Nightly Trivia Round ' || NEW.round_number::text || ' Is Live' END;
        v_body := CASE
            WHEN v_opens IS NOT NULL AND v_opens > now() + interval '15 seconds'
                THEN 'Your next match starts in about a minute. Tap to play - you have 5 minutes to answer.'
            ELSE 'Your match is open now. Tap to play - you have 5 minutes to answer.'
        END;
        FOR x IN
            SELECT DISTINCT s.participant_id
              FROM public.trivia_tournament_seats AS s
              JOIN public.trivia_tournament_matchups AS m ON m.id = s.matchup_id
             WHERE s.tournament_id = NEW.tournament_id
               AND s.round_number = NEW.round_number
               AND s.participant_kind = 'human'
               AND s.status = 'waiting'
               AND NOT m.is_bye
               AND EXISTS (SELECT 1 FROM public.push_subscriptions AS ps
                            WHERE ps.user_id = s.participant_id AND ps.is_active = true)
        LOOP
            v_tag := 'trivia_round_open:' || t.id::text || ':' || NEW.round_number::text || ':' || x.participant_id::text;
            CONTINUE WHEN EXISTS (SELECT 1 FROM public.push_outbox AS o
                                   WHERE o.recipient_user_id = x.participant_id AND o.tag = v_tag);
            INSERT INTO public.push_outbox (
                recipient_user_id, title, body, url, event, tag, status, related_entity_id)
            VALUES (x.participant_id, pg_catalog.left(v_title, 120), pg_catalog.left(v_body, 500), v_url,
                    'trivia_round_open', v_tag, 'pending', t.id);
        END LOOP;
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'trivia round live push skipped for % round %: % %',
            NEW.tournament_id, NEW.round_number, SQLSTATE, SQLERRM;
    END;
    RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public.trivia_tournament_round_live_push_v1() FROM PUBLIC, anon, authenticated;

DO $postflight$
DECLARE v_def text;
BEGIN
    v_def := pg_catalog.pg_get_functiondef('public.trivia_dispatch_nightly_reminders_v1(uuid,integer)'::regprocedure);
    IF position('LEAST(3,' IN v_def) = 0 OR position('entrants_auto_enrolled' IN v_def) = 0 THEN
        RAISE EXCEPTION 'post-flight failed: reminder dispatch not replaced';
    END IF;
END
$postflight$;

COMMIT;

-- ============================================================================
-- FORWARD ROLLBACK (part 2 at the end) (run as a new migration; immutable history is retained)
-- ============================================================================
-- 1. Point tournament.nightly back:  SELECT public.trivia_rules_set_current(
--      'tournament.nightly','tournament.nightly@1','<reason>');
--    then for each unopened, empty instance:
--      SELECT public.trivia_tournament_reprice_unopened_v1(id, '<reason>');
--    (the door moves instances to whatever version is current).
-- 2. Horse rake recycle: DROP TRIGGER trg_trivia_tournament_recycle_horse_rake
--      ON public.trivia_tournaments;
-- 3. Ceilings: trivia_ledger_set_config back to 10000 / 10000 / 6000.
-- 4. Auto-mint: restore trivia_ledger_treasury_guard without the mint call
--    (20260930043221) and DROP FUNCTION trivia_treasury_mint_to_reserve_v1(text, bigint).
--    Minted journals are immutable history; reverse only unused funds with
--    trivia_ledger_reverse, never funds already used by settled events.
--
-- PART 2 ROLLBACK
-- ============================================================================
-- BEGIN;
-- DROP TRIGGER IF EXISTS trg_trivia_tournament_round_live_push ON public.trivia_tournament_events;
-- DROP FUNCTION IF EXISTS public.trivia_tournament_round_live_push_v1();
-- -- restore trivia_dispatch_nightly_reminders_v1 from
-- -- 20261125024500_trivia_reminder_push_outbox.sql (md5 aebf0691869a98994ed5a870310100e8)
-- COMMIT;
