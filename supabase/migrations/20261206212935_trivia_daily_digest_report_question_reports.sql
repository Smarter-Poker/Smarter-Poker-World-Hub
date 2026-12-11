-- ============================================================================
-- trivia_daily_digest_report_question_reports
-- ============================================================================
-- TIER:        2 (replaces one read-only, service-only report function)
-- AUTHOR:      Claude (owner direction 2026-12-06: player-flagged questions in
--              the daily operations email)
-- AFFECTS:     public.fn_sp_digest_trivia(date)
-- IRREVERSIBLE: no (re-install 20261206212246 to drop the two counts)
--
-- Adds two counts to the Trivia report: questions players reported that day,
-- and reports still open or triaged. One valid report already quarantines a
-- question (report_quarantine_threshold = 1), so these are the review queue.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_sp_digest_trivia(p_day date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_from timestamptz := (p_day::timestamp AT TIME ZONE 'America/Chicago');
    v_to timestamptz := ((p_day + 1)::timestamp AT TIME ZONE 'America/Chicago');
    t record;
    v_nightly jsonb := NULL;
    v_players jsonb := '[]'::jsonb;
    v_reminders jsonb := '{}'::jsonb;
    v_noshows jsonb := '[]'::jsonb;
    v_pvp jsonb;
BEGIN
    SELECT n.id, n.name, n.lifecycle_state, n.entry_fee, n.start_time, n.settled_at, n.current_round, n.total_rounds
      INTO t
      FROM public.trivia_tournaments n
     WHERE n.schedule_kind = 'public_nightly' AND n.scheduled_local_date = p_day
     ORDER BY n.start_time DESC
     LIMIT 1;

    IF t.id IS NOT NULL THEN
        SELECT jsonb_build_object(
                   'name', t.name, 'state', t.lifecycle_state, 'entry_fee', t.entry_fee,
                   'start_time', t.start_time, 'settled_at', t.settled_at,
                   'rounds_played', t.current_round, 'total_rounds', t.total_rounds,
                   'entrants', count(*),
                   'real_players', count(*) FILTER (WHERE e.participant_kind = 'human'),
                   'horses', count(*) FILTER (WHERE e.participant_kind = 'horse'),
                   'diamonds_paid_out', COALESCE(sum(e.final_payout), 0),
                   'paid_to_real_players', COALESCE(sum(e.final_payout) FILTER (WHERE e.participant_kind = 'human'), 0),
                   'champion_kind', (SELECT c.participant_kind FROM public.trivia_tournament_entrants c
                                      WHERE c.tournament_id = t.id AND c.final_rank = 1 LIMIT 1))
          INTO v_nightly
          FROM public.trivia_tournament_entrants e
         WHERE e.tournament_id = t.id AND e.entry_state = 'entered';

        SELECT COALESCE(jsonb_agg(jsonb_build_object(
                   'name', e.display_name, 'funding', e.funding_source, 'entry_fee', e.entry_fee,
                   'final_rank', e.final_rank, 'payout', e.final_payout,
                   'out_in_round', e.eliminated_round,
                   'rounds_played', (SELECT count(*) FROM public.trivia_tournament_seats s
                                      WHERE s.entrant_id = e.id AND s.status = 'finished'),
                   'no_show', EXISTS (SELECT 1 FROM public.trivia_tournament_seats s
                                       WHERE s.entrant_id = e.id AND s.status = 'no_show'))
                   ORDER BY e.final_rank NULLS LAST), '[]'::jsonb)
          INTO v_players
          FROM public.trivia_tournament_entrants e
         WHERE e.tournament_id = t.id AND e.entry_state = 'entered' AND e.participant_kind = 'human';

        SELECT jsonb_build_object(
                   'push_sent', count(*) FILTER (WHERE r.push_outbox_status = 'enqueued'),
                   'push_no_device', count(*) FILTER (WHERE r.push_outbox_status = 'skipped_no_subscription'),
                   'push_other', count(*) FILTER (WHERE r.push_outbox_status NOT IN ('enqueued', 'skipped_no_subscription')),
                   'emails_sent', (SELECT count(*) FROM public.trivia_nightly_email_reminders m
                                    WHERE m.tournament_id = t.id AND m.status = 'sent'),
                   'emails_failed', (SELECT count(*) FROM public.trivia_nightly_email_reminders m
                                      WHERE m.tournament_id = t.id AND m.status <> 'sent'))
          INTO v_reminders
          FROM public.trivia_nightly_reminder_push_receipts r
         WHERE r.tournament_id = t.id;

        SELECT COALESCE(jsonb_agg(jsonb_build_object(
                   'name', e.display_name, 'cause', o.cause, 'action', o.action, 'amount', o.amount)), '[]'::jsonb)
          INTO v_noshows
          FROM public.trivia_nightly_noshow_outcomes o
          JOIN public.trivia_tournament_entrants e ON e.tournament_id = o.tournament_id AND e.participant_id = o.participant_id
         WHERE o.tournament_id = t.id;
    END IF;

    SELECT jsonb_build_object(
               'matches', count(*),
               'completed', count(*) FILTER (WHERE m.status = 'complete'),
               'stakes_total', COALESCE(sum(m.stake_amount), 0))
      INTO v_pvp
      FROM public.trivia_pvp_matches m
     WHERE m.created_at >= v_from AND m.created_at < v_to;

    RETURN jsonb_build_object(
        'day', p_day,
        'nightly', v_nightly,
        'real_players', v_players,
        'reminders', v_reminders,
        'no_shows', v_noshows,
        'pvp', v_pvp,
        'treasury', (SELECT a.balance FROM public.trivia_ledger_accounts a WHERE a.account_code = 'treasury:trivia'),
        'open_reports', (SELECT count(*) FROM public.trivia_question_reports q WHERE q.state IN ('open', 'triaged')),
        'reports_today', (SELECT count(*) FROM public.trivia_question_reports q WHERE q.created_at >= v_from AND q.created_at < v_to));
END;
$$;

REVOKE ALL ON FUNCTION public.fn_sp_digest_trivia(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_sp_digest_trivia(date) TO service_role;
