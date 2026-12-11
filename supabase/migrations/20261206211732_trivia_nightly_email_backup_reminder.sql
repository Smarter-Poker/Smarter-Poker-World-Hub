-- ============================================================================
-- trivia_nightly_email_backup_reminder
-- ============================================================================
-- TIER:        2 (new table, two new service-only functions; no money)
-- AUTHOR:      Claude (owner direction 2026-12-06, Dan: "fully build ... all of
--              these" - a backup reminder for players with no device alerts)
-- AFFECTS:     public.trivia_nightly_email_reminders (new),
--              public.trivia_nightly_email_reminder_claim_v1(integer) (new),
--              public.trivia_nightly_email_reminder_mark_v1(uuid,uuid,text,text,text) (new)
-- IRREVERSIBLE: no (drop the two functions and the table)
--
-- WHY: the 3-minute reminder is a device push. From Dec 2 to Dec 5, 3 of the
--   6 entrants it was sent for had no push subscription on any device, so it
--   was skipped (skipped_no_subscription); one of them never came back and was
--   a Round 1 no-show. Nothing reached those players.
--
-- WHAT: the workers' every-minute Nightly job calls claim_v1 a few minutes
--   before a public Nightly starts. It returns, at most once per player per
--   event, every entered player with no active push subscription, a confirmed
--   email at a real outside inbox (platform-owned addresses, which no person
--   reads, are skipped for every account) and no email unsubscribe. The worker
--   sends one email per claim through Resend and records the result with
--   mark_v1. A crash between claim and send loses that one email rather than
--   ever sending two.
--
-- HORSES ARE PLAYERS (CLAUDE.md 10.5): an email is a reminder to a person's
--   inbox. A horse has none; the engine opens and plays its rounds itself (its
--   "input device"). Horse accounts carry placeholder addresses, some on
--   outside domains (read 2026-12-06: horse.ai, hydra.bot), so mailing them
--   would reach strangers' servers. Only entrants recorded as human are
--   emailed; every rule, timer, prize and refund stays identical.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.trivia_nightly_email_reminders (
    tournament_id uuid NOT NULL,
    user_id uuid NOT NULL,
    status text NOT NULL DEFAULT 'claimed' CHECK (status IN ('claimed', 'sent', 'failed')),
    provider_id text,
    error text,
    claimed_at timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz,
    PRIMARY KEY (tournament_id, user_id)
);
ALTER TABLE public.trivia_nightly_email_reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.trivia_nightly_email_reminders FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.trivia_nightly_email_reminder_claim_v1(p_lead_minutes integer DEFAULT 6)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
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
$$;

CREATE OR REPLACE FUNCTION public.trivia_nightly_email_reminder_mark_v1(
    p_tournament_id uuid, p_user_id uuid, p_status text, p_provider_id text, p_error text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF p_status NOT IN ('sent', 'failed') THEN
        RETURN false;
    END IF;
    UPDATE public.trivia_nightly_email_reminders
       SET status = p_status, provider_id = left(p_provider_id, 200), error = left(p_error, 300), finished_at = now()
     WHERE tournament_id = p_tournament_id AND user_id = p_user_id AND status = 'claimed';
    RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.trivia_nightly_email_reminder_claim_v1(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trivia_nightly_email_reminder_mark_v1(uuid, uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_nightly_email_reminder_claim_v1(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.trivia_nightly_email_reminder_mark_v1(uuid, uuid, text, text, text) TO service_role;
