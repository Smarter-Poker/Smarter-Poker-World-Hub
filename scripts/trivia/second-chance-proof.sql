-- Second Chance (Best Early Exit) production proof. ALWAYS ROLLS BACK.
--
-- Run once after the migration is installed and read back. The whole block ends
-- in RAISE EXCEPTION, so nothing it does persists; the exception message carries
-- the evidence as JSON. Inside the doomed transaction only, it switches the
-- feature on, decides the award of the newest settled public event, reads the
-- page model, then enters the winner into the next open public event through the
-- normal entry path and reads how that entry was paid. It holds the target
-- event's row lock until it rolls back: do not run it within 15 minutes of a start.
DO $proof$
DECLARE
    v_source uuid;
    v_target uuid;
    v_off jsonb;
    v_decide jsonb;
    v_again jsonb;
    a public.trivia_second_chance_awards%ROWTYPE;
    v_status jsonb;
    v_signed_out jsonb;
    v_horse boolean;
    v_eligible_before boolean;
    v_enter jsonb;
    e public.trivia_tournament_entrants%ROWTYPE;
    v_after public.trivia_second_chance_awards%ROWTYPE;
    v_journal jsonb;
BEGIN
    SELECT t.id INTO v_source FROM public.trivia_tournaments t
     WHERE t.schedule_kind = 'public_nightly' AND t.lifecycle_state = 'settled'
       AND EXISTS (SELECT 1 FROM public.trivia_second_chance_candidates_v1(t.id))
     ORDER BY t.start_time DESC LIMIT 1;

    -- 1. Switched off: nothing is decided.
    v_off := public.trivia_second_chance_decide_v1(v_source);

    -- 2. On inside this doomed transaction: decide, and decide again.
    UPDATE public.trivia_event_flags SET enabled = true, reason = 'proof (rolled back)' WHERE key = 'second_chance';
    v_decide := public.trivia_second_chance_decide_v1(v_source);
    v_again := public.trivia_second_chance_decide_v1(v_source);
    SELECT * INTO a FROM public.trivia_second_chance_awards WHERE source_tournament_id = v_source;
    v_status := public.trivia_tournament_second_chance_v1(v_source, a.user_id);
    v_signed_out := public.trivia_tournament_second_chance_v1(v_source, NULL);
    SELECT COALESCE(p.is_horse, false) INTO v_horse FROM public.profiles p WHERE p.id = a.user_id;

    -- 3. Spend it through the normal entry path.
    SELECT t.id INTO v_target FROM public.trivia_tournaments t
     WHERE t.schedule_kind = 'public_nightly' AND t.lifecycle_state IN ('scheduled', 'registration')
       AND t.registration_opens_at <= now() AND t.start_time > now() + interval '15 minutes'
       AND NOT EXISTS (SELECT 1 FROM public.trivia_tournament_entrants x
                        WHERE x.tournament_id = t.id AND x.participant_id = a.user_id)
     ORDER BY t.start_time LIMIT 1;
    IF v_target IS NULL THEN
        RAISE EXCEPTION 'SECOND_CHANCE_PROOF_ABORTED no open public event the winner has not entered';
    END IF;
    v_eligible_before := public.trivia_second_chance_free_eligible_v1(a.user_id, v_target);
    IF v_horse THEN
        PERFORM public.trivia_tournament_engine_begin();
        PERFORM pg_catalog.set_config('app.trivia_tournament_final_fill', 'on', true);
        v_enter := public.trivia_tournament_admit(v_target, a.user_id, 'horse', NULL, NULL);
    ELSE
        v_enter := public.trivia_tournament_enter(v_target, a.user_id, 'second-chance-proof-0001');
    END IF;
    SELECT * INTO e FROM public.trivia_tournament_entrants WHERE tournament_id = v_target AND participant_id = a.user_id;
    SELECT * INTO v_after FROM public.trivia_second_chance_awards WHERE source_tournament_id = v_source;
    SELECT jsonb_build_object('operation', j.operation, 'funding_source', j.funding_source,
                              'source_event', j.source_event, 'total_debit', j.total_debit)
      INTO v_journal
      FROM public.trivia_ledger_journals j WHERE j.id = v_after.ledger_journal_id;

    RAISE EXCEPTION 'SECOND_CHANCE_PROOF %', jsonb_build_object(
        'off_decide', v_off, 'decide', v_decide, 'decide_again', v_again,
        'award', jsonb_build_object('round', a.eliminated_round, 'correct', a.correct_count, 'candidates', a.candidates,
                                    'expires_days', round(extract(epoch FROM a.expires_at - a.decided_at) / 86400)),
        'status_viewer_won', v_status #>> '{award,viewerWon}',
        'signed_out_standing', jsonb_array_length(v_signed_out -> 'standing'),
        'eligible_before', v_eligible_before,
        'enter_success', v_enter -> 'success', 'enter_error', v_enter -> 'error',
        -- 'promo_treasury' unless another free entry came first; always 'house_treasury' on the horse path.
        'entrant_funding_source', e.funding_source,
        'award_spent_on_target', v_after.redeemed_tournament_id IS NOT DISTINCT FROM v_target,
        'journal', v_journal);
END;
$proof$;
