-- ============================================================================
-- trivia_nightly_nov28_noshow_make_whole
-- ============================================================================
-- TIER:        3 (money; data only: no DDL, no function change)
-- AUTHOR:      Claude (CLAUDE.md 10.6 money grant; owner direction 2026-11-29)
-- AFFECTS:     one trivia ledger repair journal: +10 diamonds to the one human
--              entrant of the 2026-11-28 nightly, -10 from treasury:trivia
-- IRREVERSIBLE: no (trivia_ledger_reverse can reverse the repair journal)
--
-- WHY:
--   The 2026-11-28 public nightly (22b0aacf-9e2d-4b54-92dc-996b0f12d648) had
--   one human entrant (participant 47965354-0e56-43ef-931c-ddaab82af765, shown
--   as KingFish). They paid the 10-diamond entry from their wallet. Their
--   Round 1 seat is recorded as no_show and they finished 256th with no payout.
--   Round 1 never opened on their screen: the client required a manual tap
--   that the page did not reliably show, the defect fixed on 2026-11-29 (rounds
--   now open automatically). The no-show was caused by the platform, so the
--   player is made whole for the full entry, rake included.
--
-- HOW:
--   trivia_ledger_repair posts one balanced two-line journal through the
--   ledger's own idempotent path: the wallet line is a
--   tournament_entry_refund of 10 and the counter line takes 10 from
--   treasury:trivia, which received every prize of that event (all eight
--   paid places went to house-funded horses). The settled settlement, its
--   plan and the entrant rows are immutable history and are not touched.
--
-- PROOF: the identical call ran first inside a transaction that raised and
--   rolled back on 2026-11-29 21:41 UTC: wallet 2,880,192 -> 2,880,202,
--   treasury 100,000 -> 99,990, success true. The assertions below abort if the
--   board moved.
-- ============================================================================

BEGIN;

DO $make_whole$
DECLARE
    c_tournament constant uuid := '22b0aacf-9e2d-4b54-92dc-996b0f12d648';
    c_player constant uuid := '47965354-0e56-43ef-931c-ddaab82af765';
    c_key constant text := 'trivia_nightly_noshow_make_whole_22b0aacf-9e2d-4b54-92dc-996b0f12d648_47965354-0e56-43ef-931c-ddaab82af765';
    v_entrant record;
    v_seat text;
    v_treasury_before bigint;
    r jsonb;
BEGIN
    SELECT e.entry_fee, e.funding_source, e.final_payout, e.refunded_at, e.participant_kind
      INTO v_entrant
      FROM public.trivia_tournament_entrants e
     WHERE e.tournament_id = c_tournament AND e.participant_id = c_player;
    SELECT s.status INTO v_seat
      FROM public.trivia_tournament_seats s
     WHERE s.tournament_id = c_tournament AND s.participant_id = c_player AND s.round_number = 1;
    IF v_entrant IS NULL OR v_entrant.participant_kind <> 'human' OR v_entrant.entry_fee <> 10
       OR v_entrant.funding_source <> 'player_wallet' OR v_entrant.final_payout <> 0
       OR v_entrant.refunded_at IS NOT NULL OR v_seat IS DISTINCT FROM 'no_show' THEN
        RAISE EXCEPTION 'pre-flight failed: the Nov 28 entrant is not the reviewed no-show case';
    END IF;
    IF EXISTS (SELECT 1 FROM public.trivia_ledger_journals WHERE idempotency_key = c_key) THEN
        RAISE NOTICE 'make-whole already posted; nothing to do';
        RETURN;
    END IF;

    SELECT balance INTO v_treasury_before FROM public.trivia_ledger_accounts WHERE account_code = 'treasury:trivia';
    r := public.trivia_ledger_repair(
        c_key,
        jsonb_build_array(
            jsonb_build_object('account', 'wallet:' || c_player::text, 'amount', 10,
                'wallet_kind', 'tournament_entry_refund',
                'wallet_reference', 'trivia_nightly_make_whole_' || c_tournament::text || '_' || c_player::text,
                'description', 'Nightly Trivia Nov 28 entry returned: Round 1 never opened on your screen'),
            jsonb_build_object('account', 'treasury:trivia', 'amount', -10,
                'description', 'make whole: Nov 28 no-show caused by round-open defect')),
        jsonb_build_object(
            'approved_by', 'CLAUDE.md 10.6 money grant (Dan, 2026-09-02) via Claude',
            'reason', 'Platform defect: Nov 28 nightly Round 1 did not open on the client, so the only human entrant was recorded as a no-show and lost the 10-diamond entry',
            'evidence', 'trivia_tournament_seats round 1 status no_show; client fix merged 2026-11-29 (rounds open automatically); settlement 052830d2 paid horses only'),
        jsonb_build_object('source_type', 'trivia_tournament', 'source_id', c_tournament::text));
    IF COALESCE((r ->> 'success')::boolean, false) IS NOT TRUE THEN
        RAISE EXCEPTION 'make-whole failed: %', r;
    END IF;
    IF (SELECT balance FROM public.trivia_ledger_accounts WHERE account_code = 'treasury:trivia') <> v_treasury_before - 10 THEN
        RAISE EXCEPTION 'make-whole proof failed: treasury did not move by exactly 10';
    END IF;
    IF (SELECT count(*) FROM public.trivia_ledger_lines WHERE journal_id = (r ->> 'journal_id')::uuid) <> 2 THEN
        RAISE EXCEPTION 'make-whole proof failed: journal is not two lines';
    END IF;
END
$make_whole$;

COMMIT;
