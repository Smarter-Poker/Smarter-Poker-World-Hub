-- DAY ONE NOTICE, ONE PROMOTIONAL MESSAGE A DAY, AND WHETHER THEY WORK, 2 OF 2 (2026-12-25).
-- FIRST_PLAY: 76 real players held promo chips and had never bought into a game;
-- 46 of them got the chips in the last 3 days and nothing told them where to use
-- them. Between 3 and 72 hours after the chips arrive they get one notice. Chips
-- that arrived before this release get the same single notice until January 8.
-- ONE A DAY: every automatic promotional sender claims its message here first. One
-- player, one lock, one table, any 24 hours. It covers the chip notices too.
-- RESULTS: opened, played and deposited within 7 days, by stage and channel.
-- The skips move out of the list into one function, so both lists use the same ones.
-- TIER 2. Reads chip tables, moves nothing, writes only low_chip_notices.
-- ROLLBACK: the fn_low_chips_candidates body in 20261225152940, the
-- fn_low_chips_claim body in 20261225023108, then drop the eight new functions.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '8s';

DO $pre$
BEGIN
  IF md5(pg_get_functiondef('public.fn_low_chips_candidates(uuid)'::regprocedure)) IS DISTINCT FROM '452779cfd12b39d9765e63ed67739e4c' THEN
    RAISE EXCEPTION 'pre-flight failed: fn_low_chips_candidates changed since it was read';
  END IF;
  IF md5(pg_get_functiondef('public.fn_low_chips_claim(uuid,text,uuid)'::regprocedure)) IS DISTINCT FROM 'afdbb8414c1474b602249b703ebb35b1' THEN
    RAISE EXCEPTION 'pre-flight failed: fn_low_chips_claim changed since it was read';
  END IF;
END $pre$;

-- Has an automatic promotional message reached this player in the last 24 hours?
-- One that failed on every channel reached nobody and does not count.
CREATE FUNCTION public.fn_promo_told_today(p_user uuid, p_except uuid DEFAULT NULL)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.low_chip_notices x
                  WHERE x.user_id = p_user AND x.created_at > now() - interval '24 hours'
                    AND x.id IS DISTINCT FROM p_except
                    AND (x.channels = '{}'::jsonb OR EXISTS (SELECT 1 FROM jsonb_each_text(x.channels) c WHERE c.value NOT LIKE 'failed%')))
$function$;

-- Why this player may not be sent this chip notice now, or nothing.
CREATE FUNCTION public.fn_chip_notice_block(p_user uuid, p_club uuid, p_stage text, p_spell uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT CASE
    WHEN public.fn_ca_is_cert_account(p_user) OR public.fn_ca_is_fixture_account(p_user) THEN 'test_account'
    WHEN EXISTS (SELECT 1 FROM public.responsible_gaming_limits r WHERE r.user_id = p_user
       AND (r.self_excluded_until > now() OR r.cooling_off_until > now())) THEN 'self_excluded'
    -- Any deposit or loss limit, reached or not: a player who asked for
    -- a limit is never nudged to deposit.
    WHEN EXISTS (SELECT 1 FROM public.responsible_gaming_limits r WHERE r.user_id = p_user
       AND num_nonnulls(r.daily_deposit_limit, r.weekly_deposit_limit, r.monthly_deposit_limit, r.daily_loss_limit) > 0) THEN 'own_limit'
    WHEN EXISTS (SELECT 1 FROM public.notification_preferences n WHERE n.user_id = p_user AND n.mute_all IS TRUE) THEN 'muted'
    WHEN NOT EXISTS (SELECT 1 FROM public.club_members m WHERE m.user_id = p_user AND m.club_id = p_club
       AND m.role = 'player' AND COALESCE(m.is_active, true) AND COALESCE(m.status, 'active') IN ('active', 'approved')
       AND COALESCE(m.membership_lifecycle_status::text, 'active') = 'active') THEN 'not_a_player_here'
    WHEN EXISTS (SELECT 1 FROM public.tournament_players t JOIN public.tournaments e ON e.id = t.tournament_id
       WHERE t.user_id = p_user AND t.status IN ('registered', 'playing')
         AND upper(e.status::text) NOT IN ('COMPLETED', 'CANCELLED')) THEN 'in_tournament'
    WHEN EXISTS (SELECT 1 FROM public.cashout_requests q WHERE q.player_id = p_user AND q.status = 'pending') THEN 'cashout_pending'
    WHEN EXISTS (SELECT 1 FROM public.tournament_tickets k WHERE k.holder_id = p_user AND k.status = 'issued') THEN 'holds_ticket'
    -- One a spell, one in 7 days, two in 30: the four chip notices together.
    WHEN EXISTS (SELECT 1 FROM public.low_chip_notices x WHERE x.user_id = p_user
       AND ((x.stage = p_stage AND x.bust_key = p_spell)
         OR (x.stage IN ('out', 'low', 'promo', 'first_play') AND x.created_at > now() - interval '7 days')))
      OR (SELECT count(*) FROM public.low_chip_notices x WHERE x.user_id = p_user
           AND x.stage IN ('out', 'low', 'promo', 'first_play') AND x.created_at > now() - interval '30 days') >= 2 THEN 'capped'
    -- Any other promotional sender got there first today.
    WHEN public.fn_promo_told_today(p_user) THEN 'told_today'
  END
$function$;

CREATE OR REPLACE FUNCTION public.fn_low_chips_candidates(p_user uuid DEFAULT NULL)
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
    -- it names the next unlock (Club Arena #14360) nobody is listed.
    SELECT DISTINCT ON (l.user_id) l.*, f.s
      FROM (SELECT * FROM levelled x WHERE x.promo AND x.level IS NULL AND x.last_touch <= now() - interval '7 days') l
      -- OFFSET 0: work it out once. Without it PostgreSQL copies the call into
      -- every place a figure is read, about nine times a player.
      CROSS JOIN LATERAL (SELECT public.fn_ca_promo_play_through_summary(l.club_id, l.user_id) AS s OFFSET 0) f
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
           COALESCE(CASE
             WHEN s.stage = 'low' AND (s.seated OR s.last_touch > now() - interval '24 hours') THEN 'still_playing'
             WHEN s.stage = 'out' AND s.last_touch > now() - interval '1 hour' THEN 'still_playing' END,
             public.fn_chip_notice_block(s.user_id, s.club_id, s.stage, s.spell)) AS blocked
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
        CROSS JOIN LATERAL (SELECT smarter_private.promo_campaign_verdict(c, j.user_id, j.club_id) AS verdict OFFSET 0) v
       WHERE c.kind = 'deposit_match' AND c.status = 'live' AND v.verdict ->> 'state' = 'deposit'
       ORDER BY c.match_percent DESC LIMIT 1) b ON j.blocked IS NULL AND j.stage <> 'promo'
   ORDER BY j.last_touch DESC, j.user_id
$function$;

-- FIRST_PLAY: promo chips in the wallet and not one buy-in, ever. The chips are
-- the open grants, which equal the wallet's own locked figure until something is
-- played; the same columns as the list above, so one sender reads both.
CREATE FUNCTION public.fn_first_play_candidates(p_user uuid DEFAULT NULL)
RETURNS TABLE (
  user_id uuid, club_id uuid, club_name text, username text, stage text, chips numeric,
  bust_key uuid, email text, phone text, sms_consent boolean, marketing_off boolean,
  timezone text, bonus_percent numeric, bonus_max numeric, host_kind text, reload_pushed boolean, promo jsonb, blocked text
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
  WITH waiting AS MATERIALIZED (
    SELECT g.user_id, g.club_id, sum(g.remaining) AS promo, max(g.granted_at) AS arrived, min(g.expires_at) AS expires_at
      FROM public.ca_promo_play_through_grants g
      JOIN public.profiles p ON p.id = g.user_id AND p.is_horse IS NOT TRUE   -- a horse has no mailbox
     WHERE g.closed_at IS NULL AND COALESCE(g.expires_at > now(), true) AND (p_user IS NULL OR g.user_id = p_user)
     GROUP BY g.user_id, g.club_id
  ), due AS MATERIALIZED (
    SELECT DISTINCT ON (w.user_id) w.*, LEAST(w.promo, m.chip_balance) AS chips,
           md5('first_play:' || w.user_id::text)::uuid AS spell   -- once ever
      FROM waiting w
      JOIN public.club_members m ON m.club_id = w.club_id AND m.user_id = w.user_id
     WHERE LEAST(w.promo, m.chip_balance) >= 5
       AND w.arrived <= now() - interval '3 hours'
       AND (w.arrived > now() - interval '72 hours'
         -- The backlog on release day: chips from the 30 days before, for 2 weeks.
         OR (w.arrived > '2026-11-25 06:00:00+00' AND w.arrived <= '2026-12-25 18:00:00+00' AND now() < '2027-01-08 18:00:00+00'))
       AND NOT EXISTS (SELECT 1 FROM public.table_seats t WHERE t.user_id = w.user_id AND t.left_at IS NULL)
       AND NOT EXISTS (SELECT 1 FROM public.chip_ledger c WHERE c.from_entity_id = w.user_id
              AND c.from_type = 'player_wallet' AND c.to_type IN ('table_stack', 'prize_liability'))
     ORDER BY w.user_id, LEAST(w.promo, m.chip_balance) DESC, w.club_id
  )
  SELECT d.user_id, d.club_id, c.name, pr.username, 'first_play', round(d.chips, 2), d.spell,
         smarter_private.weekly_rakeback_email_destination(d.user_id, d.club_id, 'player'),
         CASE WHEN pr.phone_verified IS TRUE THEN pr.phone END,
         (public.fn_player_text_choice(d.user_id, 'low_chips') ->> 'opted_in')::boolean,
         n.marketing_enabled IS FALSE OR EXISTS (SELECT 1 FROM public.email_preferences e
            WHERE e.user_id = d.user_id AND e.unsubscribed_at IS NOT NULL),
         n.quiet_hours_tz, NULL::numeric, NULL::numeric, NULL::text, false,
         jsonb_build_object('locked', round(d.chips, 2), 'expires_at', d.expires_at),
         public.fn_chip_notice_block(d.user_id, d.club_id, 'first_play', d.spell)
    FROM due d
    JOIN public.clubs c ON c.id = d.club_id
    JOIN public.profiles pr ON pr.id = d.user_id
    LEFT JOIN public.notification_preferences n ON n.user_id = d.user_id
   ORDER BY d.arrived DESC, d.user_id
$function$;

CREATE OR REPLACE FUNCTION public.fn_low_chips_claim(p_user uuid, p_stage text, p_bust_key uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_now record;
  v_id uuid;
  v_code text;
BEGIN
  -- The same lock as fn_promo_message_claim: one player, one message at a time.
  PERFORM pg_advisory_xact_lock(hashtextextended('low_chips:' || p_user::text, 0));
  -- Asked again under the lock, so a deposit, a seat or a notice since the list
  -- was read stops this one. The statement after the lock sees it all.
  IF p_stage = 'first_play' THEN
    SELECT * INTO v_now FROM public.fn_first_play_candidates(p_user);
  ELSE
    SELECT * INTO v_now FROM public.fn_low_chips_candidates(p_user);
  END IF;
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

-- Every other promotional sender asks here before each email, text or push.
-- The same message on another channel, or again after it failed, is one message.
-- p_limited false: an owner's own announcement is never held, and takes the day.
CREATE FUNCTION public.fn_promo_message_claim(p_user uuid, p_stage text, p_key text, p_channel text, p_limited boolean DEFAULT true, p_club uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_same public.low_chip_notices;
  v_id uuid;
BEGIN
  IF p_user IS NULL OR p_key IS NULL OR p_channel IS NULL OR p_channel NOT IN ('email', 'sms', 'push')
     OR p_stage IN ('out', 'low', 'promo', 'first_play') THEN
    RAISE EXCEPTION 'a promotional message needs a player, a key, a channel and its own stage' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('low_chips:' || p_user::text, 0));
  SELECT * INTO v_same FROM public.low_chip_notices x
   WHERE x.user_id = p_user AND x.stage = p_stage AND x.message_key = p_key AND x.created_at > now() - interval '24 hours'
   ORDER BY x.created_at DESC LIMIT 1;
  IF v_same.channels ->> p_channel = 'sent' THEN RETURN jsonb_build_object('ok', false, 'reason', 'already_sent'); END IF;
  -- Another run is sending it, or died sending it: one missed beats two sent.
  IF v_same.channels ->> p_channel = 'claimed' THEN RETURN jsonb_build_object('ok', false, 'reason', 'in_progress'); END IF;
  IF p_limited AND public.fn_promo_told_today(p_user, v_same.id) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'told_today');
  END IF;
  IF v_same.id IS NOT NULL THEN
    UPDATE public.low_chip_notices SET channels = channels || jsonb_build_object(p_channel, 'claimed') WHERE id = v_same.id RETURNING id INTO v_id;
  ELSE
    INSERT INTO public.low_chip_notices (user_id, club_id, stage, bust_key, message_key, channels)
    VALUES (p_user, p_club, p_stage, gen_random_uuid(), p_key, jsonb_build_object(p_channel, 'claimed')) RETURNING id INTO v_id;
  END IF;
  RETURN jsonb_build_object('ok', true, 'id', v_id);
END
$function$;

CREATE FUNCTION public.fn_promo_message_finish(p_id uuid, p_channel text, p_result text)
RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
  UPDATE public.low_chip_notices SET channels = channels || jsonb_build_object(p_channel, left(p_result, 200)), finished_at = now()
   WHERE id = p_id AND message_key IS NOT NULL AND channels ->> p_channel = 'claimed'
$function$;

-- A cash table in this club or its union that is open now, has a free seat and
-- takes these chips. The one with the most players; when none has any, an open
-- Hold'em table at the smallest blinds, because the lobby hides empty tables and
-- shows only games these chips cannot enter. Blinds stop at 0.25/0.50, the most a
-- player with locked promo chips may play. Nothing: the club lobby.
CREATE FUNCTION public.fn_first_play_table(p_user uuid, p_club uuid)
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT t.id
    FROM public.tables t
    JOIN public.club_members m ON m.club_id = p_club AND m.user_id = p_user
    LEFT JOIN public.cash_games g ON g.id = t.cluster_id
    CROSS JOIN LATERAL (SELECT count(*) AS n FROM public.table_seats s WHERE s.table_id = t.id AND s.left_at IS NULL) seated
   WHERE (t.club_id = p_club OR t.union_id IN (SELECT u.union_id FROM public.union_clubs u WHERE u.club_id = p_club))
     AND t.tournament_id IS NULL AND t.status IN ('waiting', 'running', 'active') AND COALESCE(t.lifecycle, 'live') = 'live'
     AND t.terminal_closed_at IS NULL AND t.dealing_halted_at IS NULL AND COALESCE(t.role, 'main') = 'main'
     AND NOT COALESCE(t.is_deleted, false) AND NOT COALESCE(t.is_template, false) AND NOT COALESCE(t.is_private, false)
     AND NOT COALESCE(t.is_vip_only, false) AND NOT COALESCE(t.buy_in_authorization, false) AND COALESCE(t.career_percent_min, 0) = 0
     AND COALESCE(g.enabled, true) AND NOT COALESCE(g.lightning_enabled, false) AND COALESCE(g.cluster_mode, 'must_move') = 'must_move'
     AND t.big_blind <= 0.50 AND t.min_buy_in <= m.chip_balance
     AND public.fn_cash_game_open_seats(t.id) > 0
   ORDER BY seated.n DESC, (t.game_variant = 'nlh') DESC, t.big_blind, t.id LIMIT 1
$function$;

-- The link in a notice was opened: remember the first time on each channel, then
-- answer as fn_low_chips_open does. A text carries the bare link.
CREATE FUNCTION public.fn_low_chips_visit(p_code text, p_via text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v public.low_chip_notices;
  v_via text;
BEGIN
  SELECT * INTO v FROM public.low_chip_notices x WHERE x.code = p_code AND x.created_at > now() - interval '30 days';
  IF NOT FOUND THEN RETURN NULL; END IF;
  v_via := CASE WHEN p_via IN ('email', 'push') THEN p_via WHEN v.channels ->> 'sms' = 'sent' THEN 'sms' ELSE 'link' END;
  UPDATE public.low_chip_notices x SET opened = jsonb_build_object(v_via, now()) || x.opened WHERE x.id = v.id AND NOT x.opened ? v_via;
  RETURN public.fn_low_chips_open(p_code)
    || CASE WHEN v.stage = 'first_play' THEN jsonb_build_object('table_id', public.fn_first_play_table(v.user_id, v.club_id)) ELSE '{}'::jsonb END;
END
$function$;

-- What followed each notice. Every figure is a count of different players, and
-- each row says how many players it rests on. It does not say the notice caused
-- it: there is no group that was left alone to compare with.
CREATE FUNCTION public.fn_promo_notice_results(p_days integer DEFAULT 90)
RETURNS TABLE (stage text, channel text, notices bigint, players bigint, opened bigint, played bigint, deposited bigint, still_counting bigint, opens_tracked boolean)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
  WITH sent AS MATERIALIZED (
    SELECT n.id, n.user_id, n.stage, n.channels, n.opened, n.created_at, n.message_key IS NULL AS tracked,
           -- A buy-in: cash table or tournament.
           EXISTS (SELECT 1 FROM public.chip_ledger c WHERE c.from_entity_id = n.user_id AND c.from_type = 'player_wallet'
              AND c.to_type IN ('table_stack', 'prize_liability') AND COALESCE(c.status, 'posted') = 'posted'
              AND c.created_at > n.created_at AND c.created_at <= n.created_at + interval '7 days') AS played,
           -- A deposit is what the First Deposit Bonus calls one.
           EXISTS (SELECT 1 FROM smarter_private.promo_deposits(n.user_id) d
              WHERE d.created_at > n.created_at AND d.created_at <= n.created_at + interval '7 days'
                AND d.amount >= COALESCE((SELECT min(k.min_deposit) FROM smarter_private.promo_campaigns k
                                           WHERE k.kind = 'deposit_match' AND k.status = 'live'), 0)) AS deposited
      FROM public.low_chip_notices n
     WHERE n.created_at > now() - make_interval(days => LEAST(GREATEST(COALESCE(p_days, 90), 1), 180))
       AND EXISTS (SELECT 1 FROM jsonb_each_text(n.channels) c WHERE c.value = 'sent')
  )
  SELECT s.stage, v.channel, count(*), count(DISTINCT s.user_id),
         count(DISTINCT s.user_id) FILTER (WHERE CASE v.channel WHEN 'any' THEN s.opened <> '{}'::jsonb ELSE s.opened ? v.channel END),
         count(DISTINCT s.user_id) FILTER (WHERE s.played),
         count(DISTINCT s.user_id) FILTER (WHERE s.deposited),
         count(DISTINCT s.user_id) FILTER (WHERE s.created_at > now() - interval '7 days'),
         bool_and(s.tracked)
    FROM sent s
    CROSS JOIN LATERAL (SELECT 'any' AS channel UNION ALL SELECT c.key FROM jsonb_each_text(s.channels) c WHERE c.value = 'sent') v
   GROUP BY s.stage, v.channel
   ORDER BY s.stage, v.channel
$function$;

REVOKE ALL ON FUNCTION public.fn_promo_told_today(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_chip_notice_block(uuid, uuid, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_low_chips_candidates(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_low_chips_claim(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_first_play_candidates(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_promo_message_claim(uuid, text, text, text, boolean, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_promo_message_finish(uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_first_play_table(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_low_chips_visit(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_promo_notice_results(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_low_chips_candidates(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_low_chips_claim(uuid, text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_first_play_candidates(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_promo_message_claim(uuid, text, text, text, boolean, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_promo_message_finish(uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_low_chips_visit(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_promo_notice_results(integer) TO service_role;

DO $check$
DECLARE
  f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['fn_promo_told_today(uuid,uuid)', 'fn_chip_notice_block(uuid,uuid,text,uuid)', 'fn_low_chips_candidates(uuid)',
    'fn_low_chips_claim(uuid,text,uuid)', 'fn_first_play_candidates(uuid)', 'fn_promo_message_claim(uuid,text,text,text,boolean,uuid)',
    'fn_promo_message_finish(uuid,text,text)', 'fn_first_play_table(uuid,uuid)', 'fn_low_chips_visit(text,text)', 'fn_promo_notice_results(integer)'] LOOP
    IF has_function_privilege('authenticated', ('public.' || f)::regprocedure, 'EXECUTE') OR has_function_privilege('anon', ('public.' || f)::regprocedure, 'EXECUTE') THEN
      RAISE EXCEPTION '% is open to players', f;
    END IF;
  END LOOP;
  IF (SELECT count(*) FROM regexp_matches(pg_get_functiondef('public.fn_low_chips_candidates(uuid)'::regprocedure), 'OFFSET 0\)', 'g')) <> 2 THEN
    RAISE EXCEPTION 'low chips list works a player out more than once';
  END IF;
END $check$;
COMMIT;
