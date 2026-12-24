-- =======================================================================
-- 20261224203247_low_chips_notice.sql
-- =======================================================================
-- TIER:        2
-- AUTHOR:      World Hub lifecycle notices
-- AFFECTS:     public.low_chip_notices (new), public.fn_low_chips_candidates,
--              public.fn_low_chips_claim, public.fn_low_chips_finish (new)
-- IRREVERSIBLE: no
--
-- WHY:
--   Dan, 2026-12-24: "you should send an email and text if they are out of
--   chips, or very low to re up and or deposit to get more chips."
--
-- HOW:
--   Read only over every chip table. It decides who is out or low; the
--   lifecycle engine (src/lib/promoCampaigns/lowChipsNotice.mjs) sends.
--   Nothing here moves a chip.
--
--   OUT = nothing in any club wallet and nothing on any table.
--   LOW = under 5 chips, or under 10 percent of the last real deposit, a day
--         after the player last played and not seated.
--   WHY 5, measured on production 2026-12-24: the cheapest cash table running
--   has a 5 chip minimum buy-in (the next is 12.50; 95 of 113 open tables need
--   50), and 5 is also the 10th percentile of every human buy-in in 30 days
--   (median 25). Under 5 there is no cash seat to buy.
--
--   Both need the last thing the player did with their chips to be PLAYING
--   them. Someone who cashed out is not out of chips by accident.
--
--   One row per notice. UNIQUE (user_id, stage, bust_key) plus the claim's
--   per-player lock make a retry or two overlapping runs send once. bust_key is
--   the last wallet-to-game ledger row, so a new spell needs new chips played.
--   No foreign key: an orphan row in a notice log is harmless, a lock on
--   profiles or clubs is not.
--
-- ROLLBACK:
--   DROP FUNCTION public.fn_low_chips_finish(uuid, jsonb);
--   DROP FUNCTION public.fn_low_chips_claim(uuid, text, uuid);
--   DROP FUNCTION public.fn_low_chips_candidates(uuid);
--   DROP TABLE public.low_chip_notices;
-- =======================================================================

BEGIN;

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE public.low_chip_notices (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL,
  club_id     uuid NOT NULL,
  stage       text NOT NULL CHECK (stage IN ('out', 'low')),
  bust_key    uuid NOT NULL,
  channels    jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  UNIQUE (user_id, stage, bust_key)
);
CREATE INDEX low_chip_notices_user_created ON public.low_chip_notices (user_id, created_at DESC);
ALTER TABLE public.low_chip_notices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.low_chip_notices FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.low_chip_notices TO service_role;

CREATE FUNCTION public.fn_low_chips_candidates(p_user uuid DEFAULT NULL)
RETURNS TABLE (
  user_id uuid, club_id uuid, club_name text, username text, stage text, chips numeric,
  bust_key uuid, email text, phone text, sms_consent boolean, sms_enabled boolean,
  timezone text, bonus_percent numeric, bonus_max numeric, blocked text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
  WITH wallet AS MATERIALIZED (
    SELECT m.user_id, sum(COALESCE(m.chip_balance, 0)) AS chips
      FROM public.club_members m
      JOIN public.profiles p ON p.id = m.user_id AND p.is_horse IS NOT TRUE   -- a horse has no mailbox
     WHERE p_user IS NULL OR m.user_id = p_user
     GROUP BY m.user_id
  ), held AS MATERIALIZED (
    SELECT w.user_id, w.chips + COALESCE(s.stack, 0) AS total, COALESCE(s.seats, 0) > 0 AS seated
      FROM wallet w
      LEFT JOIN LATERAL (SELECT sum(t.stack) AS stack, count(*) AS seats FROM public.table_seats t
                          WHERE t.user_id = w.user_id AND t.left_at IS NULL) s ON true
  ), played AS MATERIALIZED (
    SELECT h.*, l.id AS play_id, l.club_id, l.created_at AS play_at
      FROM held h
      CROSS JOIN LATERAL (
        SELECT c.id, c.club_id, c.created_at, c.to_type FROM public.chip_ledger c
         WHERE c.from_entity_id = h.user_id AND c.from_type = 'player_wallet'
           AND c.to_type IN ('table_stack', 'prize_liability', 'agent_wallet', 'club_treasury', 'player_wallet', 'escrow')
           AND COALESCE(c.status, 'posted') = 'posted'
           AND c.created_at > now() - interval '7 days'
         ORDER BY c.created_at DESC, c.id LIMIT 1) l
     WHERE l.to_type IN ('table_stack', 'prize_liability') AND l.club_id IS NOT NULL
  ), staged AS MATERIALIZED (
    SELECT p.*,
           GREATEST(p.play_at,
             (SELECT max(t.left_at) FROM public.table_seats t WHERE t.user_id = p.user_id),
             (SELECT max(t.eliminated_at) FROM public.tournament_players t WHERE t.user_id = p.user_id)) AS last_touch,
           CASE WHEN p.total < 0.01 THEN 'out'
                WHEN p.total < 5 OR p.total < 0.10 * (
                  -- The same "real deposit" the First Deposit Bonus counts.
                  SELECT t.amount FROM public.chip_transactions t
                   WHERE t.to_user_id = p.user_id AND t.transaction_type IN ('agent_wallet_send', 'club_bank_send')
                     AND COALESCE(t.metadata ->> 'destination', 'player_wallet') = 'player_wallet'
                     AND t.from_user_id IS DISTINCT FROM p.user_id
                     AND t.is_reversed IS NOT TRUE AND t.clawed_back IS NOT TRUE
                   ORDER BY t.created_at DESC LIMIT 1) THEN 'low' END AS stage
      FROM played p
  ), judged AS MATERIALIZED (
    SELECT s.*, c.name AS club_name, pr.username, pr.phone, pr.phone_verified,
           n.sms_enabled, n.quiet_hours_tz,
           CASE
             WHEN public.fn_ca_is_cert_account(s.user_id) OR public.fn_ca_is_fixture_account(s.user_id) THEN 'test_account'
             WHEN EXISTS (SELECT 1 FROM public.responsible_gaming_limits r WHERE r.user_id = s.user_id
                AND (r.self_excluded_until > now() OR r.cooling_off_until > now())) THEN 'self_excluded'
             -- Any deposit or loss limit, reached or not: a player who asked for
             -- a limit is never nudged to deposit.
             WHEN EXISTS (SELECT 1 FROM public.responsible_gaming_limits r WHERE r.user_id = s.user_id
                AND num_nonnulls(r.daily_deposit_limit, r.weekly_deposit_limit, r.monthly_deposit_limit, r.daily_loss_limit) > 0) THEN 'own_limit'
             WHEN n.mute_all IS TRUE OR n.marketing_enabled IS FALSE THEN 'marketing_off'
             WHEN NOT EXISTS (SELECT 1 FROM public.club_members m WHERE m.user_id = s.user_id AND m.club_id = s.club_id
                AND m.role = 'player' AND COALESCE(m.is_active, true) AND COALESCE(m.status, 'active') IN ('active', 'approved')
                AND COALESCE(m.membership_lifecycle_status::text, 'active') = 'active') THEN 'not_a_player_here'
             WHEN EXISTS (SELECT 1 FROM public.tournament_players t JOIN public.tournaments e ON e.id = t.tournament_id
                WHERE t.user_id = s.user_id AND t.status IN ('registered', 'playing')
                  AND upper(e.status::text) NOT IN ('COMPLETED', 'CANCELLED')) THEN 'in_tournament'
             WHEN EXISTS (SELECT 1 FROM public.cashout_requests q WHERE q.player_id = s.user_id AND q.status = 'pending') THEN 'cashout_pending'
             WHEN EXISTS (SELECT 1 FROM public.tournament_tickets k WHERE k.holder_id = s.user_id AND k.status = 'issued') THEN 'holds_ticket'
             WHEN s.stage = 'low' AND (s.seated OR s.last_touch > now() - interval '24 hours') THEN 'still_playing'
             WHEN s.stage = 'out' AND s.last_touch > now() - interval '1 hour' THEN 'still_playing'
             WHEN EXISTS (SELECT 1 FROM public.low_chip_notices x WHERE x.user_id = s.user_id
                AND ((x.stage = s.stage AND x.bust_key = s.play_id) OR x.created_at > now() - interval '7 days'))
               OR (SELECT count(*) FROM public.low_chip_notices x WHERE x.user_id = s.user_id
                    AND x.created_at > now() - interval '30 days') >= 2 THEN 'capped'
           END AS blocked
      FROM staged s
      JOIN public.clubs c ON c.id = s.club_id
      JOIN public.profiles pr ON pr.id = s.user_id
      LEFT JOIN public.notification_preferences n ON n.user_id = s.user_id
     WHERE s.stage IS NOT NULL
  )
  SELECT j.user_id, j.club_id, j.club_name, j.username, j.stage, round(j.total, 2), j.play_id,
         smarter_private.weekly_rakeback_email_destination(j.user_id, j.club_id, 'player'),
         CASE WHEN j.phone_verified IS TRUE THEN j.phone END,
         -- The published terms promise promotional texts only "With Separate
         -- Opt-In". The player survey's "May We Text You About Offers" is the
         -- one place that opt-in is asked for.
         EXISTS (SELECT 1 FROM public.player_profile_survey v WHERE v.user_id = j.user_id AND v.sms_opt_in IS TRUE),
         j.sms_enabled IS DISTINCT FROM false,
         j.quiet_hours_tz, b.match_percent, b.cap, j.blocked
    FROM judged j
    LEFT JOIN LATERAL (
      -- 'deposit' is the bonus's own answer for: live, funded, switched on by
      -- this player's club and agent, and the player has never deposited.
      SELECT c.match_percent, (v.verdict ->> 'max_bonus')::numeric AS cap
        FROM smarter_private.promo_campaigns c
        CROSS JOIN LATERAL (SELECT smarter_private.promo_campaign_verdict(c, j.user_id, j.club_id) AS verdict) v
       WHERE c.kind = 'deposit_match' AND c.status = 'live' AND v.verdict ->> 'state' = 'deposit'
       ORDER BY c.match_percent DESC LIMIT 1) b ON j.blocked IS NULL
   ORDER BY j.last_touch DESC, j.user_id
$function$;

CREATE FUNCTION public.fn_low_chips_claim(p_user uuid, p_stage text, p_bust_key uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_now record;
  v_id uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('low_chips:' || p_user::text, 0));
  -- Asked again under the lock, so a deposit, a seat or a notice since the list
  -- was read stops this one. The statement after the lock sees it all.
  SELECT * INTO v_now FROM public.fn_low_chips_candidates(p_user);
  IF NOT FOUND OR v_now.stage IS DISTINCT FROM p_stage OR v_now.bust_key IS DISTINCT FROM p_bust_key THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'changed');
  END IF;
  IF v_now.blocked IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', v_now.blocked);
  END IF;
  INSERT INTO public.low_chip_notices (user_id, club_id, stage, bust_key)
  VALUES (p_user, v_now.club_id, p_stage, p_bust_key)
  ON CONFLICT (user_id, stage, bust_key) DO NOTHING RETURNING id INTO v_id;
  IF v_id IS NULL THEN RETURN jsonb_build_object('ok', false, 'reason', 'capped'); END IF;
  RETURN jsonb_build_object('ok', true, 'id', v_id);
END
$function$;

CREATE FUNCTION public.fn_low_chips_finish(p_id uuid, p_channels jsonb)
RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
  UPDATE public.low_chip_notices SET channels = COALESCE(p_channels, '{}'::jsonb), finished_at = now()
   WHERE id = p_id AND finished_at IS NULL
$function$;

REVOKE ALL ON FUNCTION public.fn_low_chips_candidates(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_low_chips_claim(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_low_chips_finish(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_low_chips_candidates(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_low_chips_claim(uuid, text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_low_chips_finish(uuid, jsonb) TO service_role;

COMMIT;
