-- THE LOW CHIPS LIST WORKS OUT EACH PLAYER ONCE (2026-12-25).
-- The first send, 9:17 AM Chicago on December 25, reached nobody. The list took
-- 12 seconds and the job may wait 8. The promo summary costs about 43 ms and was
-- worked out again for every figure read from it. Measured on production: the
-- same 106 rows, 11.8 s before and 2.4 s after.
-- TIER 2. Replaces one read-only function; same rows, arguments and grants.
-- ROLLBACK: the body in 20261225023108_low_chips_notice_functions.sql.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '8s';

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
    -- it names the next quarter (Club Arena #14360) nobody is listed.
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
        CROSS JOIN LATERAL (SELECT smarter_private.promo_campaign_verdict(c, j.user_id, j.club_id) AS verdict OFFSET 0) v
       WHERE c.kind = 'deposit_match' AND c.status = 'live' AND v.verdict ->> 'state' = 'deposit'
       ORDER BY c.match_percent DESC LIMIT 1) b ON j.blocked IS NULL AND j.stage <> 'promo'
   ORDER BY j.last_touch DESC, j.user_id
$function$;

DO $check$
BEGIN
  IF (SELECT count(*) FROM regexp_matches(pg_get_functiondef('public.fn_low_chips_candidates(uuid)'::regprocedure), 'OFFSET 0\)', 'g')) <> 2 THEN
    RAISE EXCEPTION 'low chips list still works a player out more than once';
  END IF;
  IF has_function_privilege('authenticated', 'public.fn_low_chips_candidates(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'low chips list is open to players';
  END IF;
END $check$;
COMMIT;
