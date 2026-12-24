-- =======================================================================
-- 20261224203247_low_chips_notice.sql
-- =======================================================================
-- TIER:        2
-- AUTHOR:      World Hub lifecycle notices
-- AFFECTS:     public.low_chip_notices (new), public.fn_low_chips_candidates,
--              public.fn_low_chips_claim, public.fn_low_chips_finish,
--              public.fn_low_chips_host, public.fn_low_chips_open (new),
--              public.player_text_choices, public.fn_player_text_choice,
--              public.fn_set_player_text_choice (new)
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
--   PROMO (approved the same day) = holds locked promo chips and has not played
--   for 7 days. Never someone who is out or low, never an expired promo, once
--   per promo spell. It is listed here so that every skip and cap below is
--   shared: nobody gets two kinds in one week.
--
--   One row per notice. UNIQUE (user_id, stage, bust_key) plus the claim's
--   per-player lock make a retry or two overlapping runs send once. bust_key is
--   the last wallet-to-game ledger row, so a new spell needs new chips played;
--   for a promo it names the club and the start of the promo cycle.
--
--   Each notice has a short code, smarter.poker/go/c/<code>, so no text carries
--   a raw id. It opens a message to the agent or owner who published a number
--   for the First Deposit Bonus, read again when the link is opened.
--
--   TEXTS need the player's own yes, asked for in Notification Settings and
--   kept in player_text_choices with the time, the wording version and the
--   number it was given for. A new number needs a new yes. The published terms
--   promise promotional texts only "With Separate Opt-In".
--
--   No foreign key: an orphan row in a notice log is harmless, a lock on
--   profiles or clubs is not.
--
-- ROLLBACK:
--   DROP FUNCTION public.fn_low_chips_finish(uuid, jsonb);
--   DROP FUNCTION public.fn_low_chips_claim(uuid, text, uuid);
--   DROP FUNCTION public.fn_low_chips_candidates(uuid);
--   DROP FUNCTION public.fn_low_chips_open(text);
--   DROP FUNCTION public.fn_low_chips_host(uuid, uuid);
--   DROP FUNCTION public.fn_set_player_text_choice(uuid, text, boolean, text);
--   DROP FUNCTION public.fn_player_text_choice(uuid, text);
--   DROP TABLE public.low_chip_notices;
--   Keep player_text_choices: it is the record of who agreed to be texted.
-- =======================================================================

BEGIN;

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE public.low_chip_notices (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL,
  club_id     uuid NOT NULL,
  stage       text NOT NULL CHECK (stage IN ('out', 'low', 'promo')),
  bust_key    uuid NOT NULL,
  -- 48 random bits: short enough for a text, far too many to guess.
  code        text NOT NULL UNIQUE DEFAULT left(replace(gen_random_uuid()::text, '-', ''), 12),
  channels    jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  UNIQUE (user_id, stage, bust_key)
);
CREATE INDEX low_chip_notices_user_created ON public.low_chip_notices (user_id, created_at DESC);
ALTER TABLE public.low_chip_notices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.low_chip_notices FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.low_chip_notices TO service_role;

CREATE TABLE public.player_text_choices (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id         uuid NOT NULL,
  topic           text NOT NULL CHECK (topic IN ('low_chips')),
  opted_in        boolean NOT NULL,
  wording_version text NOT NULL CHECK (length(wording_version) BETWEEN 1 AND 40),
  phone           text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT opted_in OR phone IS NOT NULL)
);
CREATE INDEX player_text_choices_latest ON public.player_text_choices (user_id, topic, id DESC);
ALTER TABLE public.player_text_choices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.player_text_choices FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.player_text_choices TO service_role;

-- What the player last chose. A yes given for another number is not a yes now.
CREATE FUNCTION public.fn_player_text_choice(p_user uuid, p_topic text)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT jsonb_build_object(
           'opted_in', COALESCE(c.opted_in AND p.phone_verified IS TRUE AND c.phone = p.phone, false),
           'wording_version', c.wording_version, 'chosen_at', c.created_at,
           'phone_verified', p.phone_verified IS TRUE AND p.phone IS NOT NULL,
           'phone_ending', CASE WHEN p.phone_verified IS TRUE THEN right(regexp_replace(p.phone, '\D', '', 'g'), 4) END)
    FROM public.profiles p
    LEFT JOIN LATERAL (SELECT * FROM public.player_text_choices x
                        WHERE x.user_id = p.id AND x.topic = p_topic ORDER BY x.id DESC LIMIT 1) c ON true
   WHERE p.id = p_user
$function$;

CREATE FUNCTION public.fn_set_player_text_choice(p_user uuid, p_topic text, p_on boolean, p_wording_version text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_phone text;
BEGIN
  SELECT p.phone INTO v_phone FROM public.profiles p WHERE p.id = p_user AND p.phone_verified IS TRUE;
  IF p_on AND v_phone IS NULL THEN RETURN jsonb_build_object('error', 'verify_phone'); END IF;
  INSERT INTO public.player_text_choices (user_id, topic, opted_in, wording_version, phone)
  VALUES (p_user, p_topic, p_on, p_wording_version, v_phone);
  RETURN public.fn_player_text_choice(p_user, p_topic);
END
$function$;

-- The agent, or the club owner for a player with no agent, who switched the
-- First Deposit Bonus on and published a number for players to text.
CREATE FUNCTION public.fn_low_chips_host(p_user uuid, p_club uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT jsonb_build_object('phone', h.host ->> 'phone', 'kind',
           CASE WHEN EXISTS (SELECT 1 FROM public.club_members m
                               JOIN public.club_members a ON a.club_id = m.club_id AND a.user_id = m.agent_id
                                AND a.role IN ('agent', 'super_agent', 'sub_agent') AND COALESCE(a.is_active, true)
                                AND COALESCE(a.status, 'active') IN ('active', 'approved')
                              WHERE m.club_id = p_club AND m.user_id = p_user) THEN 'agent' ELSE 'club' END)
    FROM smarter_private.promo_campaigns c
    CROSS JOIN LATERAL (SELECT smarter_private.promo_deposit_host(c.id, c.max_bonus, p_user, p_club, 'player') AS host) h
   WHERE c.kind = 'deposit_match' AND c.status = 'live'
     AND (c.club_id = p_club OR EXISTS (SELECT 1 FROM public.union_clubs u WHERE u.union_id = c.union_id AND u.club_id = p_club))
     AND (h.host ->> 'on')::boolean AND h.host ->> 'phone' ~ '^\+[1-9][0-9]{7,14}$'
   ORDER BY c.created_at DESC LIMIT 1
$function$;

CREATE FUNCTION public.fn_low_chips_candidates(p_user uuid DEFAULT NULL)
RETURNS TABLE (
  user_id uuid, club_id uuid, club_name text, username text, stage text, chips numeric,
  bust_key uuid, email text, phone text, sms_consent boolean, marketing_off boolean,
  timezone text, bonus_percent numeric, bonus_max numeric, host_kind text, reload_pushed boolean, promo jsonb, blocked text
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
  ), promo AS MATERIALIZED (
    -- One row per club where the player still holds an open promo.
    SELECT h.user_id, h.total, h.seated, g.club_id,
           md5(g.club_id::text || min(g.cycle_started_at)::text)::uuid AS spell, min(g.granted_at) AS granted_at,
           (SELECT max(c.created_at) FROM public.chip_ledger c WHERE c.from_entity_id = h.user_id
              AND c.from_type = 'player_wallet' AND c.to_type IN ('table_stack', 'prize_liability')) AS last_play
      FROM held h
      JOIN public.ca_promo_play_through_grants g ON g.user_id = h.user_id AND g.closed_at IS NULL
     WHERE h.total >= 5 AND NOT h.seated
     GROUP BY h.user_id, h.total, h.seated, g.club_id
  ), base AS (
    SELECT p.user_id, p.total, p.seated, p.club_id, p.play_id AS spell, p.play_at AS at, false AS promo FROM played p
    UNION ALL
    SELECT p.user_id, p.total, p.seated, p.club_id, p.spell, COALESCE(p.last_play, p.granted_at), true FROM promo p
  ), levelled AS MATERIALIZED (
    SELECT p.*,
           GREATEST(p.at,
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
                   ORDER BY t.created_at DESC LIMIT 1) THEN 'low' END AS level
      FROM base p
  ), idle AS MATERIALIZED (
    -- PROMO: locked promo chips, nothing played for 7 days, and not out or low,
    -- which has its own notice. The figures are the wallet's own summary; until
    -- it names the next quarter (Club Arena #14337) nobody is listed.
    SELECT DISTINCT ON (l.user_id) l.*, f.s
      FROM (SELECT * FROM levelled x WHERE x.promo AND x.level IS NULL AND x.last_touch <= now() - interval '7 days') l
      CROSS JOIN LATERAL (SELECT public.fn_ca_promo_play_through_summary(l.club_id, l.user_id) AS s) f
     WHERE (f.s ->> 'next_unlock_fees')::numeric > 0 AND (f.s ->> 'next_unlock_chips')::numeric > 0
       AND (f.s ->> 'locked')::numeric > COALESCE((f.s ->> 'expired_locked')::numeric, 0)
       AND COALESCE((f.s ->> 'next_expiry_at')::timestamptz > now(), true)
     ORDER BY l.user_id, (f.s ->> 'locked')::numeric DESC, l.club_id
  ), staged AS (
    SELECT l.user_id, l.total, l.seated, l.club_id, l.spell, l.last_touch, l.level AS stage, NULL::jsonb AS promo
      FROM levelled l WHERE NOT l.promo AND l.level IS NOT NULL
    UNION ALL
    SELECT i.user_id, i.total, i.seated, i.club_id, i.spell, i.last_touch, 'promo', jsonb_build_object(
             'locked', (i.s ->> 'locked')::numeric - COALESCE((i.s ->> 'expired_locked')::numeric, 0),
             'next_fees', i.s -> 'next_unlock_fees', 'next_chips', i.s -> 'next_unlock_chips',
             'fee_target', i.s -> 'fee_target', 'fee_progress', i.s -> 'fee_progress',
             'open_grants', i.s -> 'open_grants', 'expires_at', i.s -> 'next_expiry_at')
      FROM idle i
  ), judged AS MATERIALIZED (
    SELECT s.*, c.name AS club_name, pr.username, pr.phone, pr.phone_verified,
           n.quiet_hours_tz,
           -- Off for email and push. A text the player asked for by name still goes.
           n.marketing_enabled IS FALSE OR EXISTS (SELECT 1 FROM public.email_preferences e
              WHERE e.user_id = s.user_id AND e.unsubscribed_at IS NOT NULL) AS marketing_off,
           CASE
             WHEN public.fn_ca_is_cert_account(s.user_id) OR public.fn_ca_is_fixture_account(s.user_id) THEN 'test_account'
             WHEN EXISTS (SELECT 1 FROM public.responsible_gaming_limits r WHERE r.user_id = s.user_id
                AND (r.self_excluded_until > now() OR r.cooling_off_until > now())) THEN 'self_excluded'
             -- Any deposit or loss limit, reached or not: a player who asked for
             -- a limit is never nudged to deposit.
             WHEN EXISTS (SELECT 1 FROM public.responsible_gaming_limits r WHERE r.user_id = s.user_id
                AND num_nonnulls(r.daily_deposit_limit, r.weekly_deposit_limit, r.monthly_deposit_limit, r.daily_loss_limit) > 0) THEN 'own_limit'
             WHEN n.mute_all IS TRUE THEN 'muted'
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
                AND ((x.stage = s.stage AND x.bust_key = s.spell) OR x.created_at > now() - interval '7 days'))
               OR (SELECT count(*) FROM public.low_chip_notices x WHERE x.user_id = s.user_id
                    AND x.created_at > now() - interval '30 days') >= 2 THEN 'capped'
           END AS blocked
      FROM staged s
      JOIN public.clubs c ON c.id = s.club_id
      JOIN public.profiles pr ON pr.id = s.user_id
      LEFT JOIN public.notification_preferences n ON n.user_id = s.user_id
  )
  SELECT j.user_id, j.club_id, j.club_name, j.username, j.stage, round(j.total, 2), j.spell,
         smarter_private.weekly_rakeback_email_destination(j.user_id, j.club_id, 'player'),
         CASE WHEN j.phone_verified IS TRUE THEN j.phone END,
         (public.fn_player_text_choice(j.user_id, 'low_chips') ->> 'opted_in')::boolean,
         j.marketing_off, j.quiet_hours_tz, b.match_percent, b.cap,
         CASE WHEN j.blocked IS NULL AND j.stage <> 'promo' THEN public.fn_low_chips_host(j.user_id, j.club_id) ->> 'kind' END,
         -- The Kings Club reload push says the same thing; never ring twice for it.
         EXISTS (SELECT 1 FROM public.notifications r WHERE r.user_id = j.user_id
                  AND r.type = 'kings_club_reload_ready' AND r.created_at > now() - interval '7 days'),
         j.promo, j.blocked
    FROM judged j
    LEFT JOIN LATERAL (
      -- 'deposit' is the bonus's own answer for: live, funded, switched on by
      -- this player's club and agent, and the player has never deposited.
      SELECT c.match_percent, (v.verdict ->> 'max_bonus')::numeric AS cap
        FROM smarter_private.promo_campaigns c
        CROSS JOIN LATERAL (SELECT smarter_private.promo_campaign_verdict(c, j.user_id, j.club_id) AS verdict) v
       WHERE c.kind = 'deposit_match' AND c.status = 'live' AND v.verdict ->> 'state' = 'deposit'
       ORDER BY c.match_percent DESC LIMIT 1) b ON j.blocked IS NULL AND j.stage <> 'promo'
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
  v_code text;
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
  ON CONFLICT (user_id, stage, bust_key) DO NOTHING RETURNING id, code INTO v_id, v_code;
  IF v_id IS NULL THEN RETURN jsonb_build_object('ok', false, 'reason', 'capped'); END IF;
  RETURN jsonb_build_object('ok', true, 'id', v_id, 'code', v_code);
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

-- smarter.poker/go/c/<code>: where the notice's link goes, for 30 days.
CREATE FUNCTION public.fn_low_chips_open(p_code text)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT jsonb_build_object('club_id', n.club_id, 'club_name', c.name, 'stage', n.stage, 'player_number', p.player_number,
           'bonus_percent', b.match_percent, 'host', public.fn_low_chips_host(n.user_id, n.club_id))
    FROM public.low_chip_notices n
    JOIN public.clubs c ON c.id = n.club_id
    JOIN public.profiles p ON p.id = n.user_id
    LEFT JOIN LATERAL (
      SELECT k.match_percent FROM smarter_private.promo_campaigns k
       WHERE k.kind = 'deposit_match' AND k.status = 'live'
         AND smarter_private.promo_campaign_verdict(k, n.user_id, n.club_id) ->> 'state' = 'deposit'
       ORDER BY k.match_percent DESC LIMIT 1) b ON true
   WHERE n.code = p_code AND n.created_at > now() - interval '30 days'
$function$;

REVOKE ALL ON FUNCTION public.fn_low_chips_candidates(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_low_chips_claim(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_low_chips_finish(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_low_chips_candidates(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_low_chips_claim(uuid, text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_low_chips_finish(uuid, jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.fn_low_chips_host(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_low_chips_open(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_player_text_choice(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_set_player_text_choice(uuid, text, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_low_chips_open(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_player_text_choice(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_set_player_text_choice(uuid, text, boolean, text) TO service_role;

COMMIT;
