-- 2026-12-11: Nightly & 1 PM Matinee Tournament Hardening Migration
-- 1. Scope trivia_nightly_noshow_review_v1 play-attempt matching to
--    (a.round_number IS NULL OR a.round_number = x.round_number) so Round N
--    activity cannot falsely classify a Round N+1 absence as a CRITICAL system
--    no-show, and label 1 PM Matinee vs 8 PM Nightly accurately.
-- 2. Make trivia_nightly_noshow_pending_alerts_v1, trivia_dispatch_nightly_reminders_v1,
--    and trivia_tournament_round_live_push_v1 Matinee-aware (13:00 CT).
-- 3. Expose entry.seatTicket in trivia_tournament_receipt_v1 and
--    viewer.seatTicketExpiresAt in trivia_tournament_instance_dto.
-- 4. Scope trivia_nightly_seat_ticket_on_daily_submit trigger to NEW.user_id
--    instead of scanning all daily sessions on every qualifying submit.

DO $$
BEGIN
    IF md5(pg_get_functiondef('public.trivia_nightly_noshow_review_v1(integer)'::regprocedure))
       IS DISTINCT FROM '732754549ba4dea4930c29b275cfa8aa' THEN
        RAISE EXCEPTION 'installed body changed for public.trivia_nightly_noshow_review_v1(integer)';
    END IF;
    IF md5(pg_get_functiondef('public.trivia_nightly_noshow_pending_alerts_v1()'::regprocedure))
       IS DISTINCT FROM '0d27b8963a08a3b90412054df42a5bb1' THEN
        RAISE EXCEPTION 'installed body changed for public.trivia_nightly_noshow_pending_alerts_v1()';
    END IF;
    IF md5(pg_get_functiondef('public.trivia_dispatch_nightly_reminders_v1(uuid,integer)'::regprocedure))
       IS DISTINCT FROM '1c990208bf33761a49c2816c20759899' THEN
        RAISE EXCEPTION 'installed body changed for public.trivia_dispatch_nightly_reminders_v1(uuid,integer)';
    END IF;
    IF md5(pg_get_functiondef('public.trivia_tournament_round_live_push_v1()'::regprocedure))
       IS DISTINCT FROM '16ba555014e6cd91c3cf1c7091c562fa' THEN
        RAISE EXCEPTION 'installed body changed for public.trivia_tournament_round_live_push_v1()';
    END IF;
    IF md5(pg_get_functiondef('public.trivia_tournament_receipt_v1(uuid,uuid)'::regprocedure))
       IS DISTINCT FROM '18e2573423c076636bee59e49cdf1839' THEN
        RAISE EXCEPTION 'installed body changed for public.trivia_tournament_receipt_v1(uuid,uuid)';
    END IF;
    IF md5(pg_get_functiondef('public.trivia_tournament_instance_dto(uuid,uuid)'::regprocedure))
       IS DISTINCT FROM 'bbac5b6ecf2c95507cf68f94693d332d' THEN
        RAISE EXCEPTION 'installed body changed for public.trivia_tournament_instance_dto(uuid,uuid)';
    END IF;
    IF md5(pg_get_functiondef('public.trivia_nightly_seat_ticket_on_daily_submit()'::regprocedure))
       IS DISTINCT FROM 'b1b86efd38d95e958c781ba99b93d469' THEN
        RAISE EXCEPTION 'installed body changed for public.trivia_nightly_seat_ticket_on_daily_submit()';
    END IF;
END $$;

CREATE OR REPLACE FUNCTION public.trivia_nightly_noshow_review_v1(p_days integer DEFAULT 3)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    x record;
    v_attempts integer;
    v_cause text;
    v_action text;
    v_amount integer;
    v_key text;
    v_res jsonb;
    v_journal uuid;
    v_events jsonb := '[]'::jsonb;
    v_reviewed integer := 0;
    v_refunded integer := 0;
    v_event_label text;
    v_slot_short text;
BEGIN
    FOR x IN
        SELECT DISTINCT ON (e.tournament_id, e.participant_id)
               e.tournament_id, e.participant_id, e.participant_kind, e.display_name, e.entry_fee,
               e.funding_source, e.refunded_at, s.round_number, r.opens_at, r.deadline_at,
               t.scheduled_local_date, t.scheduled_local_time
          FROM public.trivia_tournaments t
          JOIN public.trivia_tournament_entrants e ON e.tournament_id = t.id
          JOIN public.trivia_tournament_seats s ON s.tournament_id = t.id AND s.entrant_id = e.id AND s.status = 'no_show'
          JOIN public.trivia_tournament_bracket_rounds r ON r.tournament_id = t.id AND r.round_number = s.round_number
         WHERE t.schedule_kind = 'public_nightly'
           AND t.lifecycle_state = 'settled'
           AND t.settled_at > now() - make_interval(days => GREATEST(1, LEAST(COALESCE(p_days, 3), 30)))
           -- Presence is recorded from this release on; an older event has no
           -- record to judge by (and Nov 28 was already made whole by hand).
           AND t.settled_at >= timestamptz '2026-12-07 00:00:00+00'
           AND NOT EXISTS (SELECT 1 FROM public.trivia_nightly_noshow_outcomes o
                            WHERE o.tournament_id = e.tournament_id AND o.participant_id = e.participant_id)
         ORDER BY e.tournament_id, e.participant_id, s.round_number
    LOOP
        v_reviewed := v_reviewed + 1;
        v_event_label := CASE WHEN x.scheduled_local_time = time '13:00' THEN 'Trivia Matinee' ELSE 'Nightly Trivia' END;
        v_slot_short := CASE WHEN x.scheduled_local_time = time '13:00' THEN 'Matinee' ELSE 'Nightly' END;
        SELECT count(*) INTO v_attempts
          FROM public.trivia_tournament_play_attempts a
         WHERE a.tournament_id = x.tournament_id
           AND a.participant_id = x.participant_id
           AND (a.round_number IS NULL OR a.round_number = x.round_number)
           AND a.created_at BETWEEN x.opens_at - interval '30 seconds' AND x.deadline_at + interval '30 seconds';
        v_cause := CASE WHEN v_attempts > 0 THEN 'system' ELSE 'absent' END;
        v_amount := 0;
        v_journal := NULL;

        IF x.refunded_at IS NOT NULL OR COALESCE(x.entry_fee, 0) <= 0 THEN
            v_action := 'none_not_player_funded';
        ELSIF v_cause = 'system' AND x.funding_source IN ('player_wallet', 'promo_treasury') THEN
            v_action := 'refunded';
        ELSIF v_cause = 'absent' AND x.funding_source = 'player_wallet' THEN
            v_action := CASE WHEN EXISTS (
                    SELECT 1 FROM public.trivia_nightly_noshow_outcomes o
                     WHERE o.participant_id = x.participant_id AND o.action = 'grace_refunded'
                       AND o.decided_at > now() - interval '30 days')
                THEN 'none_grace_used' ELSE 'grace_refunded' END;
        ELSE
            v_action := 'none_not_player_funded';
        END IF;

        IF v_action IN ('refunded', 'grace_refunded') THEN
            v_amount := x.entry_fee;
            v_key := 'trivia_nightly_noshow_refund_' || x.tournament_id::text || '_' || x.participant_id::text;
            v_res := public.trivia_ledger_repair(
                v_key,
                jsonb_build_array(
                    jsonb_build_object('account', 'wallet:' || x.participant_id::text, 'amount', v_amount,
                        'wallet_kind', 'tournament_entry_refund',
                        'wallet_reference', 'trivia_nightly_noshow_' || x.tournament_id::text || '_' || x.participant_id::text,
                        'description', CASE WHEN v_cause = 'system'
                            THEN v_event_label || ' entry returned: your round did not open on our side'
                            ELSE v_event_label || ' entry returned once: you missed Round ' || x.round_number || ', play another event' END),
                    jsonb_build_object('account', 'treasury:trivia', 'amount', -v_amount,
                        'description', v_slot_short || ' no-show entry returned (' || v_cause || ')')),
                jsonb_build_object(
                    'approved_by', 'CLAUDE.md 10.6 money grant (Dan, 2026-09-02); owner direction 2026-12-06',
                    'reason', CASE WHEN v_cause = 'system'
                        THEN 'Platform-caused no-show: the player requested the round inside its window and the seat never opened'
                        ELSE 'Absent no-show grace: one paid tournament entry returned per 30 days' END,
                    'evidence', jsonb_build_object('round', x.round_number, 'attempts_in_window', v_attempts,
                                                   'opens_at', x.opens_at, 'deadline_at', x.deadline_at)::text),
                jsonb_build_object('source_type', 'trivia_tournament', 'source_id', x.tournament_id::text));
            IF COALESCE((v_res ->> 'success')::boolean, false) IS TRUE THEN
                v_journal := NULLIF(v_res ->> 'journal_id', '')::uuid;
                v_refunded := v_refunded + 1;
            ELSE
                v_action := 'refund_failed';
                v_amount := 0;
            END IF;
        END IF;

        INSERT INTO public.trivia_nightly_noshow_outcomes
            (tournament_id, participant_id, round_number, cause, funding_source, entry_fee, action, amount,
             ledger_journal_id, attempts_in_window, detail)
        VALUES (x.tournament_id, x.participant_id, x.round_number, v_cause, x.funding_source, COALESCE(x.entry_fee, 0),
                v_action, v_amount, v_journal, v_attempts,
                jsonb_build_object('participant_kind', x.participant_kind,
                                   'ledger', CASE WHEN v_action = 'refund_failed' THEN v_res ELSE NULL END))
        ON CONFLICT (tournament_id, participant_id) DO NOTHING;

        IF v_cause = 'system' OR v_action = 'refund_failed' THEN
            v_events := v_events || jsonb_build_array(jsonb_build_object(
                'event_key', 'trivia_nightly_noshow:' || x.tournament_id::text || ':' || x.participant_id::text,
                'alertname', CASE WHEN v_action = 'refund_failed' THEN 'TriviaNightlyNoShowRefundFailed' ELSE 'TriviaNightlySystemNoShow' END,
                'status', 'firing',
                'severity', 'critical',
                'summary', v_slot_short || ' ' || x.scheduled_local_date || ': ' || x.display_name || ' tried to open Round '
                           || x.round_number || ' (' || v_attempts || ' requests) but the seat never opened. Entry '
                           || CASE v_action WHEN 'refunded' THEN 'returned automatically (' || v_amount || ' Diamonds).'
                                            WHEN 'refund_failed' THEN 'NOT returned: ledger refused.'
                                            ELSE 'not player-funded; nothing to return.' END,
                'tournament_id', x.tournament_id,
                'participant_id', x.participant_id));
        END IF;
    END LOOP;
    RETURN jsonb_build_object('success', true, 'reviewed', v_reviewed, 'refunded', v_refunded, 'events', v_events);
END;
$function$;

CREATE OR REPLACE FUNCTION public.trivia_nightly_noshow_pending_alerts_v1()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT jsonb_build_object('success', true, 'events', COALESCE(jsonb_agg(jsonb_build_object(
               'event_key', 'trivia_nightly_noshow:' || o.tournament_id::text || ':' || o.participant_id::text,
               'alertname', CASE WHEN o.action = 'refund_failed' THEN 'TriviaNightlyNoShowRefundFailed'
                                 ELSE 'TriviaNightlySystemNoShow' END,
               'status', 'firing',
               'severity', 'critical',
               'summary', (CASE WHEN t.scheduled_local_time = time '13:00' THEN 'Matinee ' ELSE 'Nightly ' END)
                          || t.scheduled_local_date || ': ' || COALESCE(e.display_name, 'a player') || ' '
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

CREATE OR REPLACE FUNCTION public.trivia_dispatch_nightly_reminders_v1(p_tournament_id uuid DEFAULT NULL::uuid, p_window_minutes integer DEFAULT 20)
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

    v_title := CASE
        WHEN v_tournament.scheduled_local_time = time '13:00'
            THEN 'Trivia Matinee Starts In 3 Minutes'
        ELSE 'Nightly Trivia Starts In 3 Minutes'
    END;
    v_url := '/hub/trivia/tournaments?tournamentId=' || v_tournament.id::text;
    v_message := pg_catalog.format(
        '%s starts at ' || pg_catalog.to_char(v_tournament.scheduled_local_time, 'FMHH12:MI AM')
            || ' CT. Open it now and your Round 1 questions load automatically.',
        COALESCE(
            NULLIF(pg_catalog.btrim(v_tournament.name), ''),
            CASE WHEN v_tournament.scheduled_local_time = time '13:00'
                THEN 'Trivia Matinee 1 PM CT'
                ELSE 'Tonight at 8 - Trivia Nightly' END
        )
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
    v_prefix text;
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
        SELECT tt.id, tt.name, tt.schedule_kind, tt.total_rounds, tt.scheduled_local_time
          INTO t
          FROM public.trivia_tournaments AS tt
         WHERE tt.id = NEW.tournament_id;
        IF NOT FOUND OR t.schedule_kind IS DISTINCT FROM 'public_nightly' THEN
            RETURN NULL;
        END IF;
        v_opens := NULLIF(NEW.payload ->> 'opens_at', '')::timestamptz;
        v_final := t.total_rounds IS NOT NULL AND NEW.round_number = t.total_rounds;
        v_url := '/hub/trivia/tournaments?tournamentId=' || t.id::text;
        v_prefix := CASE WHEN t.scheduled_local_time = time '13:00' THEN 'Trivia Matinee' ELSE 'Nightly Trivia' END;
        v_title := CASE WHEN v_final THEN v_prefix || ' Final Is Live'
                        ELSE v_prefix || ' Round ' || NEW.round_number::text || ' Is Live' END;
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

CREATE OR REPLACE FUNCTION public.trivia_tournament_receipt_v1(p_tournament_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
SELECT CASE WHEN e.id IS NULL THEN jsonb_build_object('success', false, 'error', 'not_entered')
       ELSE jsonb_build_object(
           'success', true,
           'tournamentId', e.tournament_id,
           'entry', jsonb_build_object(
               'reference', e.entry_reference,
               'amount', e.entry_fee,
               'fundingSource', e.funding_source,
               'seatTicket', EXISTS (
                   SELECT 1 FROM public.trivia_nightly_seat_tickets k
                    WHERE k.used_tournament_id = e.tournament_id AND k.user_id = e.participant_id
               ),
               'at', e.entered_at,
               'journalId', e.ledger_journal_id),
           'refund', CASE WHEN e.entry_state = 'refunded' THEN jsonb_build_object(
                         'reference', e.refund_reference, 'amount', e.entry_fee, 'at', e.refunded_at) END,
           'payout', CASE WHEN COALESCE(e.final_payout, 0) > 0 THEN jsonb_build_object(
                         'reference', e.payout_reference, 'amount', e.final_payout, 'rank', e.final_rank) END,
           'settlement', (SELECT jsonb_build_object('state', st.state, 'settlementId', st.id,
                                                    'idempotencyKey', st.idempotency_key)
                            FROM public.trivia_settlements st
                           WHERE st.subject_type = 'tournament' AND st.subject_id = e.tournament_id)) END
  FROM (SELECT 1) one
  LEFT JOIN public.trivia_tournament_entrants e
    ON e.tournament_id = p_tournament_id AND e.participant_id = p_user_id
$function$;

CREATE OR REPLACE FUNCTION public.trivia_tournament_instance_dto(p_tournament_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
SELECT jsonb_build_object(
    'tournamentId', t.id,
    'name', t.name,
    'scheduleKind', t.schedule_kind,
    'officialTimezone', t.schedule_timezone,
    'localDate', t.scheduled_local_date,
    'localStartTime', to_char(t.scheduled_local_time, 'HH24:MI'),
    'startsAt', t.start_time,
    'plannedEndAt', t.end_time,
    'registrationOpensAt', t.registration_opens_at,
    'registrationClosesAt', t.registration_closes_at,
    'state', t.lifecycle_state,
    'rulesVersionId', t.rules_version_id,
    'rulesProvisional', COALESCE((SELECT rv.provisional FROM public.trivia_rules_versions rv WHERE rv.id = t.rules_version_id), false),
    'currency', 'diamonds',
    'entryFee', (t.format_snapshot->>'entry_fee')::integer,
    'rakePerEntry', CASE WHEN (t.format_snapshot->>'entry_fee')::integer > 0
        THEN GREATEST((t.format_snapshot->>'rake_minimum')::integer,
                      round((t.format_snapshot->>'entry_fee')::integer * (t.format_snapshot->>'rake_rate_bp')::integer / 10000.0)::integer)
        ELSE 0 END,
    'bracketCapacity', t.bracket_capacity,
    'horseTarget', t.horse_target,
    'horsesEntered', c.horses,
    'humansEntered', c.humans,
    'humanSeatsRemaining', GREATEST(0, t.bracket_capacity - t.horse_target - c.humans),
    'estimatedPrizePool', c.net_pool,
    'projectedEntrants', pp.entrants,
    'projectedPrizePool', pp.pool,
    'prizePoolBasis', CASE WHEN t.lifecycle_state IN ('scheduled', 'registration', 'held') THEN 'projected' ELSE 'actual' END,
    'format', jsonb_build_object(
        'questionsPerRound', (t.format_snapshot->>'questions_per_round')::integer,
        'shotClockSeconds', (t.format_snapshot->>'shot_clock_seconds')::integer,
        'roundWindowSeconds', (t.format_snapshot->>'round_window_seconds')::integer,
        'transitionSeconds', jsonb_build_array((t.format_snapshot->>'transition_seconds')::integer,
                                               (t.format_snapshot->>'transition_max_seconds')::integer),
        'tieBreak', jsonb_build_array('more_correct', 'lower_total_answer_time', 'earlier_completion', 'better_seed'),
        'horsesDisclosed', true),
    'terminalReason', t.terminal_reason,
    'viewer', CASE WHEN p_user_id IS NULL THEN NULL ELSE (
        SELECT jsonb_build_object('entered', e.id IS NOT NULL, 'entrantId', e.id, 'entryReference', e.entry_reference,
                                  'entryState', e.entry_state,
                                  'freeEntry', COALESCE(e.funding_source = 'promo_treasury', false),
                                  'firstNightlyFree', (e.id IS NULL AND t.schedule_kind = 'public_nightly'
                                      AND t.lifecycle_state IN ('scheduled', 'registration')
                                      AND public.trivia_nightly_first_entry_free_eligible_v1(p_user_id)),
                                  'seatTicket', (e.id IS NULL AND t.schedule_kind = 'public_nightly'
                                      AND t.lifecycle_state IN ('scheduled', 'registration')
                                      AND NOT public.trivia_nightly_first_entry_free_eligible_v1(p_user_id)
                                      AND public.trivia_nightly_seat_ticket_available_v1(p_user_id)),
                                  'seatTicketExpiresAt', (SELECT min(k.expires_at)
                                                            FROM public.trivia_nightly_seat_tickets k
                                                           WHERE k.user_id = p_user_id
                                                             AND k.used_at IS NULL
                                                             AND k.expires_at > now()))
          FROM (SELECT 1) one
          LEFT JOIN public.trivia_tournament_entrants e
            ON e.tournament_id = t.id AND e.participant_id = p_user_id) END)
  FROM public.trivia_tournaments t
  CROSS JOIN LATERAL (
      SELECT count(*) FILTER (WHERE e.participant_kind = 'horse' AND e.entry_state = 'entered') AS horses,
             count(*) FILTER (WHERE e.participant_kind = 'human' AND e.entry_state = 'entered') AS humans,
             COALESCE(sum(e.net_contribution) FILTER (WHERE e.entry_state = 'entered'), 0) AS net_pool
        FROM public.trivia_tournament_entrants e WHERE e.tournament_id = t.id) c
  CROSS JOIN LATERAL public.trivia_nightly_projected_pool_v1(t.format_snapshot, t.bracket_capacity,
      c.humans + c.horses, t.horse_population_mode IS DISTINCT FROM 'disabled') pp
 WHERE t.id = p_tournament_id AND t.engine_version IS NOT NULL
$function$;

CREATE OR REPLACE FUNCTION public.trivia_nightly_seat_ticket_on_daily_submit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_day date;
    v_to timestamptz;
BEGIN
    BEGIN
        IF NEW.mode IS DISTINCT FROM 'daily'
           OR NEW.submitted_at IS NULL
           OR COALESCE(NEW.correct_count, 0) < 8
           OR COALESCE(array_length(NEW.question_ids, 1), 0) NOT BETWEEN 8 AND 10 THEN
            RETURN NULL;
        END IF;
        v_day := (NEW.submitted_at AT TIME ZONE 'America/Chicago')::date;
        v_to := ((v_day + 1)::timestamp AT TIME ZONE 'America/Chicago');
        INSERT INTO public.trivia_nightly_seat_tickets (
            user_id, earned_day, source_session_id, correct_count, expires_at
        )
        SELECT NEW.user_id, v_day, NEW.id, NEW.correct_count, v_to + interval '7 days'
         WHERE NOT EXISTS (
             SELECT 1 FROM public.trivia_nightly_seat_tickets k
              WHERE k.user_id = NEW.user_id
                AND k.used_at IS NULL
                AND k.expires_at > now()
         )
        ON CONFLICT (user_id, earned_day) DO NOTHING;
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'seat ticket issue at submit skipped (hourly backstop will issue): %', SQLERRM;
    END;
    RETURN NULL;
END;
$function$;
