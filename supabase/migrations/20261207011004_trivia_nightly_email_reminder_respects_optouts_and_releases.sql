-- ============================================================================
-- trivia_nightly_email_reminder_respects_optouts_and_releases
-- ============================================================================
-- TIER: 2 (notification path, no money)   IRREVERSIBLE: no
-- AUTHOR: Claude (2026-12-06 audit of the Nightly backup email, owner direction
--         "check for any and all bugs ... and harden")
--
-- Two defects found in 20261206211732_trivia_nightly_email_backup_reminder:
--   1. The claim honoured only email_preferences.unsubscribed_at. A player who
--      turned email off (notification_preferences.email_enabled = false), muted
--      everything (mute_all) or turned tournament alerts or reminders off
--      (notification_preferences.tournament_alerts,
--      user_notification_preferences.tournament_reminders) would still be
--      mailed. Every opt-out the platform stores is now honoured.
--   2. A claim the worker never attempted (its time budget ran out) was marked
--      failed, and the claim's NOT EXISTS made it permanent: that player never
--      got the email even with minutes left. The mark now accepts 'released',
--      which deletes a still-'claimed' row so the next minute's run sends it.
--      Nothing was sent for a released claim, so this cannot send twice.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.trivia_nightly_email_reminder_claim_v1(p_lead_minutes integer DEFAULT 6)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_out jsonb;
BEGIN
    WITH target AS (
        SELECT t.id, t.name, t.start_time
          FROM public.trivia_tournaments t
         WHERE t.schedule_kind = 'public_nightly'
           AND t.lifecycle_state IN ('scheduled', 'registration', 'held')
           AND t.start_time > now()
           AND t.start_time <= now() + make_interval(mins => GREATEST(1, LEAST(COALESCE(p_lead_minutes, 6), 15)))
    ), eligible AS (
        SELECT g.id AS tournament_id, g.name, g.start_time, e.participant_id AS user_id, e.display_name,
               u.email
          FROM target g
          JOIN public.trivia_tournament_entrants e ON e.tournament_id = g.id AND e.entry_state = 'entered'
                                                   AND e.participant_kind = 'human'
          JOIN auth.users u ON u.id = e.participant_id
         WHERE u.email IS NOT NULL
           AND u.email_confirmed_at IS NOT NULL
           AND u.deleted_at IS NULL
           AND lower(split_part(u.email, '@', 2)) NOT LIKE '%smarter.poker'
           AND NOT EXISTS (SELECT 1 FROM public.push_subscriptions s
                            WHERE s.user_id = e.participant_id AND s.is_active = true)
           AND NOT EXISTS (SELECT 1 FROM public.email_preferences p
                            WHERE p.user_id = e.participant_id AND p.unsubscribed_at IS NOT NULL)
           AND NOT EXISTS (SELECT 1 FROM public.notification_preferences n
                            WHERE n.user_id = e.participant_id
                              AND (n.email_enabled IS FALSE OR n.mute_all IS TRUE OR n.tournament_alerts IS FALSE))
           AND NOT EXISTS (SELECT 1 FROM public.user_notification_preferences un
                            WHERE un.user_id = e.participant_id AND un.tournament_reminders IS FALSE)
           AND NOT EXISTS (SELECT 1 FROM public.trivia_nightly_email_reminders r
                            WHERE r.tournament_id = g.id AND r.user_id = e.participant_id)
    ), claimed AS (
        INSERT INTO public.trivia_nightly_email_reminders (tournament_id, user_id)
        SELECT tournament_id, user_id FROM eligible
        ON CONFLICT (tournament_id, user_id) DO NOTHING
        RETURNING tournament_id, user_id
    )
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
               'tournament_id', el.tournament_id, 'user_id', el.user_id, 'email', el.email,
               'display_name', el.display_name, 'tournament_name', el.name, 'start_time', el.start_time)), '[]'::jsonb)
      INTO v_out
      FROM claimed c JOIN eligible el ON el.tournament_id = c.tournament_id AND el.user_id = c.user_id;
    RETURN jsonb_build_object('success', true, 'claims', v_out);
END;
$function$;

CREATE OR REPLACE FUNCTION public.trivia_nightly_email_reminder_mark_v1(p_tournament_id uuid, p_user_id uuid, p_status text, p_provider_id text, p_error text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
    IF p_status = 'released' THEN
        -- Never attempted: return the claim so the next run can send it.
        DELETE FROM public.trivia_nightly_email_reminders
         WHERE tournament_id = p_tournament_id AND user_id = p_user_id AND status = 'claimed';
        RETURN FOUND;
    END IF;
    IF p_status NOT IN ('sent', 'failed') THEN
        RETURN false;
    END IF;
    UPDATE public.trivia_nightly_email_reminders
       SET status = p_status, provider_id = left(p_provider_id, 200), error = left(p_error, 300), finished_at = now()
     WHERE tournament_id = p_tournament_id AND user_id = p_user_id AND status = 'claimed';
    RETURN FOUND;
END;
$function$;

REVOKE ALL ON FUNCTION public.trivia_nightly_email_reminder_claim_v1(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trivia_nightly_email_reminder_mark_v1(uuid, uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_nightly_email_reminder_claim_v1(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.trivia_nightly_email_reminder_mark_v1(uuid, uuid, text, text, text) TO service_role;

DO $assert$
BEGIN
    IF position('user_notification_preferences' IN pg_get_functiondef('public.trivia_nightly_email_reminder_claim_v1(integer)'::regprocedure)) = 0
       OR position('''released''' IN pg_get_functiondef('public.trivia_nightly_email_reminder_mark_v1(uuid, uuid, text, text, text)'::regprocedure)) = 0 THEN
        RAISE EXCEPTION 'post-apply assertion failed';
    END IF;
    IF has_function_privilege('anon', 'public.trivia_nightly_email_reminder_claim_v1(integer)', 'EXECUTE') THEN
        RAISE EXCEPTION 'post-apply assertion failed: claim reachable by anon';
    END IF;
END;
$assert$;
