-- ============================================================================
-- trivia_nightly_noshow_alerts_redeliver_and_digest_accuracy
-- ============================================================================
-- TIER: 2 (alerting and reporting; no ledger change)   IRREVERSIBLE: no
-- AUTHOR: Claude (2026-12-06 audit, owner direction "check for any and all
--         bugs ... then harden each one so they can't break or regress")
--
-- 1. A no-show alert was lost for good when delivery failed once. The review
--    commits the refund and its outcome row before it returns the alert
--    events, and later runs skip any entrant with an outcome row, so one
--    Production Alerts outage at the hourly run meant the owner never heard
--    of a platform-caused no-show or a refused refund. Outcomes now carry
--    alert_delivered_at; trivia_nightly_noshow_pending_alerts_v1 returns every
--    alert-worthy outcome not yet delivered (seven days), and
--    trivia_nightly_noshow_alerts_delivered_v1 stamps them after a good
--    receipt. The pool guard delivers from the pending list, never from the
--    review's one-time return.
-- 2. The alert always said "tried to open Round N but the seat never opened",
--    also for an ABSENT player whose grace refund the ledger refused. The
--    pending list words each alert by its cause.
-- 3. The daily ops email called a Daily seat-ticket entry a "free first entry"
--    (both are funding_source promo_treasury). Each player row now carries
--    seat_ticket from trivia_nightly_seat_tickets.used_tournament_id.
-- 4. emails_failed counted every row that was not 'sent', including claims
--    still in flight. It now counts 'failed' only, with emails_pending beside it.
-- ============================================================================

ALTER TABLE public.trivia_nightly_noshow_outcomes
    ADD COLUMN IF NOT EXISTS alert_delivered_at timestamptz;

CREATE OR REPLACE FUNCTION public.trivia_nightly_noshow_pending_alerts_v1()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT jsonb_build_object('success', true, 'events', COALESCE(jsonb_agg(jsonb_build_object(
               'event_key', 'trivia_nightly_noshow:' || o.tournament_id::text || ':' || o.participant_id::text,
               'alertname', CASE WHEN o.action = 'refund_failed' THEN 'TriviaNightlyNoShowRefundFailed'
                                 ELSE 'TriviaNightlySystemNoShow' END,
               'status', 'firing',
               'severity', 'critical',
               'summary', 'Nightly ' || t.scheduled_local_date || ': ' || COALESCE(e.display_name, 'a player') || ' '
                          || CASE WHEN o.cause = 'system'
                                  THEN 'tried to open Round ' || o.round_number || ' (' || o.attempts_in_window
                                       || ' requests) but the seat never opened. Entry '
                                       || CASE o.action WHEN 'refunded' THEN 'returned automatically (' || o.amount || ' Diamonds).'
                                                        WHEN 'refund_failed' THEN 'NOT returned: ledger refused.'
                                                        ELSE 'not player-funded; nothing to return.' END
                                  ELSE 'missed Round ' || o.round_number || ' (no requests). The once-a-month grace refund was '
                                       || 'NOT returned: ledger refused.' END,
               'tournament_id', o.tournament_id,
               'participant_id', o.participant_id) ORDER BY o.decided_at), '[]'::jsonb))
      FROM public.trivia_nightly_noshow_outcomes o
      JOIN public.trivia_tournaments t ON t.id = o.tournament_id
      LEFT JOIN public.trivia_tournament_entrants e ON e.tournament_id = o.tournament_id AND e.participant_id = o.participant_id
     WHERE o.alert_delivered_at IS NULL
       AND (o.cause = 'system' OR o.action = 'refund_failed')
       AND o.decided_at > now() - interval '7 days'
$function$;

CREATE OR REPLACE FUNCTION public.trivia_nightly_noshow_alerts_delivered_v1(p_event_keys text[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_count integer;
BEGIN
    UPDATE public.trivia_nightly_noshow_outcomes o
       SET alert_delivered_at = now()
     WHERE o.alert_delivered_at IS NULL
       AND ('trivia_nightly_noshow:' || o.tournament_id::text || ':' || o.participant_id::text) = ANY (COALESCE(p_event_keys, '{}'));
    GET DIAGNOSTICS v_count = ROW_COUNT;
    RETURN v_count;
END;
$function$;

REVOKE ALL ON FUNCTION public.trivia_nightly_noshow_pending_alerts_v1() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trivia_nightly_noshow_alerts_delivered_v1(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_nightly_noshow_pending_alerts_v1() TO service_role;
GRANT EXECUTE ON FUNCTION public.trivia_nightly_noshow_alerts_delivered_v1(text[]) TO service_role;

CREATE FUNCTION pg_temp.trivia_patch_fn(p_fn regprocedure, p_old text, p_new text)
 RETURNS void
 LANGUAGE plpgsql
AS $patch$
DECLARE
    v_def text := pg_catalog.pg_get_functiondef(p_fn);
    v_hits integer := (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old);
BEGIN
    IF v_hits <> 1 THEN
        RAISE EXCEPTION 'patch of % expected its target once, found % time(s): %', p_fn, v_hits, left(p_old, 80);
    END IF;
    EXECUTE replace(v_def, p_old, p_new);
END;
$patch$;

SELECT pg_temp.trivia_patch_fn('public.fn_sp_digest_trivia(date)'::regprocedure,
    $$'name', e.display_name, 'funding', e.funding_source, 'entry_fee', e.entry_fee,$$,
    $$'name', e.display_name, 'funding', e.funding_source, 'entry_fee', e.entry_fee,
                   'seat_ticket', EXISTS (SELECT 1 FROM public.trivia_nightly_seat_tickets k
                                           WHERE k.user_id = e.participant_id AND k.used_tournament_id = t.id),$$);
SELECT pg_temp.trivia_patch_fn('public.fn_sp_digest_trivia(date)'::regprocedure,
    $$WHERE m.tournament_id = t.id AND m.status <> 'sent'))$$,
    $$WHERE m.tournament_id = t.id AND m.status = 'failed'),
                   'emails_pending', (SELECT count(*) FROM public.trivia_nightly_email_reminders m
                                       WHERE m.tournament_id = t.id AND m.status = 'claimed'))$$);

DO $assert$
BEGIN
    IF position('seat_ticket' IN pg_get_functiondef('public.fn_sp_digest_trivia(date)'::regprocedure)) = 0
       OR position('emails_pending' IN pg_get_functiondef('public.fn_sp_digest_trivia(date)'::regprocedure)) = 0 THEN
        RAISE EXCEPTION 'post-apply assertion failed: digest patches did not land';
    END IF;
    IF has_function_privilege('anon', 'public.trivia_nightly_noshow_pending_alerts_v1()', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public.trivia_nightly_noshow_alerts_delivered_v1(text[])', 'EXECUTE') THEN
        RAISE EXCEPTION 'post-apply assertion failed: alert functions reachable by a client';
    END IF;
END;
$assert$;
