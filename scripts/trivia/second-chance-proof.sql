-- Second Chance (Best Early Exit) production proof. ALWAYS ROLLS BACK.
--
-- Run once after 20261203070310 is installed and read back. The whole block
-- ends in RAISE EXCEPTION, so nothing it does persists; the exception message
-- carries the evidence as JSON. It switches the award on inside the doomed
-- transaction only, decides the award for a settled public event, reads the
-- page model, then redeems the award by entering the winner into an open
-- public event through the normal entry RPC and checks the funding path.
--
-- Arguments (edit before running):
--   v_source: a settled public Nightly with humans out in round 1 or 2
--   v_target: a public Nightly whose registration is open
DO $proof$
DECLARE
    v_source uuid := '4ceb0b43-9667-4a3f-b5ac-9c2b57e0be74';
    v_target uuid := 'e00ece1a-39e7-4304-850e-c0ccb558c79a';
    v_off jsonb;
    v_decide jsonb;
    v_again jsonb;
    a public.trivia_second_chance_awards%ROWTYPE;
    v_status jsonb;
    v_first_free boolean;
    v_eligible_before boolean;
    v_enter jsonb;
    e public.trivia_tournament_entrants%ROWTYPE;
    v_after public.trivia_second_chance_awards%ROWTYPE;
    v_eligible_after boolean;
    v_journal jsonb;
    v_admit text := pg_catalog.pg_get_functiondef('public.trivia_tournament_admit(uuid,uuid,text,text,bigint)'::regprocedure);
    c_hold constant text := E'            IF NOT v_free THEN\n                v_res := public.trivia_ledger_hold(';
    v_flag_refusal jsonb;
BEGIN
    -- 1. Switched off: nothing is decided.
    v_off := public.trivia_second_chance_decide_v1(v_source);

    -- 2. The 1 PM switch refuses to turn on without the per-slot index (when it is missing).
    v_flag_refusal := public.trivia_event_flag_set('second_daily_start', true, 'proof (rolled back)');

    -- 3. Switch on inside this doomed transaction, decide, decide again.
    UPDATE public.trivia_event_flags SET enabled = true, reason = 'proof (rolled back)' WHERE key = 'second_chance';
    v_decide := public.trivia_second_chance_decide_v1(v_source);
    v_again := public.trivia_second_chance_decide_v1(v_source);
    SELECT * INTO a FROM public.trivia_second_chance_awards WHERE source_tournament_id = v_source;
    v_status := public.trivia_tournament_second_chance_v1(v_source, a.user_id);

    -- 4. Redeem through the normal entry path.
    IF EXISTS (SELECT 1 FROM public.trivia_tournament_entrants x
                WHERE x.tournament_id = v_target AND x.participant_id = a.user_id) THEN
        RAISE EXCEPTION 'SECOND_CHANCE_PROOF_ABORTED winner already entered the target event; pick another open public event';
    END IF;
    v_first_free := public.trivia_nightly_first_entry_free_eligible_v1(a.user_id);
    v_eligible_before := public.trivia_second_chance_free_eligible_v1(a.user_id, v_target);
    v_enter := public.trivia_tournament_enter(v_target, a.user_id, 'second-chance-proof-0001');
    SELECT * INTO e FROM public.trivia_tournament_entrants WHERE tournament_id = v_target AND participant_id = a.user_id;
    SELECT * INTO v_after FROM public.trivia_second_chance_awards WHERE source_tournament_id = v_source;
    v_eligible_after := public.trivia_second_chance_free_eligible_v1(a.user_id, v_target);
    SELECT jsonb_build_object('operation', j.operation, 'funding_source', j.funding_source,
                              'source_event', j.source_event, 'total_debit', j.total_debit,
                              'purpose', j.request ->> 'purpose')
      INTO v_journal
      FROM public.trivia_ledger_journals j WHERE j.id = v_after.ledger_journal_id;

    RAISE EXCEPTION 'SECOND_CHANCE_PROOF %', jsonb_build_object(
        'off_decide', v_off,
        'flag_refusal_without_slot_index', v_flag_refusal,
        'decide', v_decide,
        'decide_again', v_again,
        'award', jsonb_build_object('user_set', a.user_id IS NOT NULL, 'round', a.eliminated_round,
                                    'correct', a.correct_count, 'candidates', a.candidates,
                                    'expires_days', round(extract(epoch FROM a.expires_at - a.decided_at) / 86400)),
        'status_enabled', v_status ->> 'enabled',
        'status_viewer_won', v_status #>> '{award,viewerWon}',
        'status_standing_count', jsonb_array_length(v_status -> 'standing'),
        'first_nightly_free_eligible', v_first_free,
        'eligible_before', v_eligible_before,
        'enter', v_enter - 'journal_id' - 'entrant_id' - 'entry_reference',
        'entrant_funding_source', e.funding_source,
        'entrant_fee', e.entry_fee,
        'award_redeemed_into_target', v_after.redeemed_tournament_id = v_target,
        'eligible_after', v_eligible_after,
        'journal', v_journal,
        'hold_anchor_count_for_streak_patch',
            (length(v_admit) - length(replace(v_admit, c_hold, ''))) / length(c_hold));
END;
$proof$;
