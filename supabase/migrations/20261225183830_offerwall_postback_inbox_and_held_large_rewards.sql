-- =======================================================================
-- 20261225183830_offerwall_postback_inbox_and_held_large_rewards.sql
-- =======================================================================
-- TIER:        3
-- AUTHOR:      Micro Tasks payout safety
-- AFFECTS:     public.offerwall_postback_inbox (new), public.offerwall_hold_policy (new),
--              public.offerwall_ledger (release_at), public.fn_offerwall_settle,
--              public.fn_offerwall_release_due_holds (new)
-- IRREVERSIBLE: no (see ROLLBACK)
-- INSTALL:     before the code that uses it is merged
--
-- WHY:
--   1. On 2026-12-22 the database refused a real 10 Diamond reward six times.
--      The partner gave up and the message existed nowhere else, so the reward
--      could not be paid. A verified partner message is now stored before it
--      is settled.
--   2. Partners take a reward back days after they report it. A reward of 5,000
--      Diamonds or more is now written as 'held' and credited 7 days later.
--
-- HOW:
--   fn_offerwall_settle is rebuilt from the live body by exact replacements.
--   Each one must be found the expected number of times, and the md5 is checked
--   before and after. Everything not named here is byte for byte the same.
--     credit >= 5000    status 'held', release_at = now + 7 days, full amount on
--                       the row, no journal row, no balance change.
--     started earlier   an offer the player started or opened before this file
--                       was installed was listed without a hold, so it credits.
--                       Activity rows hold the offer id with and without the
--                       provider prefix; both are matched.
--     offer id unknown  held.
--     reversal of held  the credit becomes 'reversed' with no debit.
--     daily cap         a held reward counts on the day it was earned.
--   fn_offerwall_release_due_holds(player) credits that player's due rows. It
--   takes the profile lock settle takes, in the same order, and journals under
--   the reference id the credit path uses, which is unique, so a reward cannot
--   be paid twice.
--   No stored row changes. Nothing is scheduled here.
-- =======================================================================

BEGIN;

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- ── 1. Every verified partner message, stored before it is settled ───────
CREATE TABLE public.offerwall_postback_inbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  transaction_id text NOT NULL,
  kind text NOT NULL,
  user_id uuid,
  event jsonb NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  settled_at timestamptz,
  outcome text,
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  CONSTRAINT offerwall_postback_inbox_message_key UNIQUE (provider, transaction_id, kind)
);
CREATE INDEX offerwall_postback_inbox_unsettled_idx
  ON public.offerwall_postback_inbox (user_id, received_at)
  WHERE settled_at IS NULL;
ALTER TABLE public.offerwall_postback_inbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.offerwall_postback_inbox FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.offerwall_postback_inbox TO service_role;

-- ── 2. When holds began: the moment this file was installed ──────────────
CREATE TABLE public.offerwall_hold_policy (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  holds_began_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.offerwall_hold_policy DEFAULT VALUES;
ALTER TABLE public.offerwall_hold_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.offerwall_hold_policy FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.offerwall_hold_policy TO service_role;

-- ── 3. The ledger can hold a reward until a date ─────────────────────────
ALTER TABLE public.offerwall_ledger ADD COLUMN release_at timestamptz;
ALTER TABLE public.offerwall_ledger
  ADD CONSTRAINT offerwall_ledger_held_has_release_at CHECK (status <> 'held' OR release_at IS NOT NULL);
CREATE INDEX offerwall_ledger_held_idx
  ON public.offerwall_ledger (user_id, release_at)
  WHERE status = 'held';

-- ── 4. fn_offerwall_settle, from the live body ───────────────────────────
DO $settle$
DECLARE
  signature constant text := 'public.fn_offerwall_settle(text,text,text,uuid,text,integer,numeric,integer,jsonb,jsonb)';
  body text;
  prior_acl aclitem[];
  prior_config text[];
  edit record;
BEGIN
  IF to_regprocedure(signature) IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: fn_offerwall_settle is missing';
  END IF;
  body := pg_get_functiondef(signature::regprocedure);
  SELECT p.proacl, p.proconfig INTO prior_acl, prior_config FROM pg_proc p WHERE p.oid = signature::regprocedure;
  -- The body 20261224200749 installs, read from production on 2026-12-25.
  IF md5(body) IS DISTINCT FROM 'e8e018d4a396e23addeeb7f427490446' THEN
    RAISE EXCEPTION 'pre-flight failed: fn_offerwall_settle changed since it was read (md5 %)', md5(body);
  END IF;

  FOR edit IN
    SELECT * FROM (VALUES
      (1, 1,
$a$  v_offer_id text;
BEGIN
$a$,
$b$  v_offer_id text;
  v_release_at timestamptz;
BEGIN
$b$),
      (2, 2,
$a$(kind = 'credit' AND status = 'credited')$a$,
$b$(kind = 'credit' AND status IN ('credited', 'held'))$b$),
      (3, 1,
$a$      v_status := CASE WHEN coalesce(p_diamonds, 0) <= 0 THEN 'below_one_diamond' ELSE 'daily_cap' END;
    ELSE
$a$,
$b$      v_status := CASE WHEN coalesce(p_diamonds, 0) <= 0 THEN 'below_one_diamond' ELSE 'daily_cap' END;
    ELSIF v_award >= 5000 AND NOT EXISTS (
      -- Listed without a hold: this player opened the offer before holds began.
      SELECT 1
        FROM public.offerwall_user_activity oua
        CROSS JOIN public.offerwall_hold_policy policy
       WHERE oua.user_id = p_user_id
         AND oua.provider = p_provider
         AND oua.event IN ('start', 'click')
         AND oua.created_at < policy.holds_began_at
         AND nullif(btrim(coalesce(p_raw->>'offerId', '')), '') IS NOT NULL
         AND oua.offer_id IN (btrim(p_raw->>'offerId'), p_provider || ':' || btrim(p_raw->>'offerId'))
    ) THEN
      v_status := 'held';
      v_release_at := now() + interval '7 days';
    ELSE
$b$),
      (4, 1,
$a$      payout_usd, diamonds, fraud_flags, raw_payload
    ) VALUES (
      p_provider, p_transaction_id, p_reference_id, p_user_id, 'credit', v_status,
      coalesce(p_payout_usd, 0), v_award, coalesce(p_fraud_flags, '[]'::jsonb), coalesce(p_raw, '{}'::jsonb)
    );
    RETURN jsonb_build_object('ok', true, 'status', v_status, 'diamonds', v_award);
$a$,
$b$      payout_usd, diamonds, fraud_flags, raw_payload, release_at
    ) VALUES (
      p_provider, p_transaction_id, p_reference_id, p_user_id, 'credit', v_status,
      coalesce(p_payout_usd, 0), v_award, coalesce(p_fraud_flags, '[]'::jsonb), coalesce(p_raw, '{}'::jsonb), v_release_at
    );
    IF v_status = 'held' THEN
      RETURN jsonb_build_object('ok', true, 'status', 'held', 'diamonds', v_award, 'release_at', v_release_at);
    END IF;
    RETURN jsonb_build_object('ok', true, 'status', v_status, 'diamonds', v_award);
$b$),
      (5, 1,
$a$         AND kind = 'credit'
         AND status = 'credited'
$a$,
$b$         AND kind = 'credit'
         AND status IN ('credited', 'held')
$b$),
      (6, 1,
$a$  IF NOT FOUND OR v_credit.status <> 'credited' THEN
$a$,
$b$  IF NOT FOUND OR v_credit.status NOT IN ('credited', 'held') THEN
$b$),
      (7, 1,
$a$  v_debit := least(v_credit.diamonds, greatest(v_balance, 0));
$a$,
$b$  -- A held reward never reached the balance: there is nothing to take back.
  IF v_credit.status = 'held' THEN
    v_credit.diamonds := 0;
  END IF;

  v_debit := least(v_credit.diamonds, greatest(v_balance, 0));
$b$)
    ) AS edits(step, expected, before_text, after_text)
    ORDER BY step
  LOOP
    IF length(body) - length(replace(body, edit.before_text, '')) <> edit.expected * length(edit.before_text) THEN
      RAISE EXCEPTION 'pre-flight failed: edit % was not found exactly % time(s)', edit.step, edit.expected;
    END IF;
    body := replace(body, edit.before_text, edit.after_text);
  END LOOP;

  EXECUTE body;

  IF md5(pg_get_functiondef(signature::regprocedure)) IS DISTINCT FROM '02e4afc1cc0e1a663ba9a24c3dd51688' THEN
    RAISE EXCEPTION 'post-apply failed: fn_offerwall_settle differs from the tested build (md5 %)',
      md5(pg_get_functiondef(signature::regprocedure));
  END IF;
  IF (SELECT p.proacl FROM pg_proc p WHERE p.oid = signature::regprocedure) IS DISTINCT FROM prior_acl
     OR (SELECT p.proconfig FROM pg_proc p WHERE p.oid = signature::regprocedure) IS DISTINCT FROM prior_config THEN
    RAISE EXCEPTION 'post-apply failed: the grants or search_path of fn_offerwall_settle changed';
  END IF;
END
$settle$;

REVOKE ALL ON FUNCTION public.fn_offerwall_settle(text,text,text,uuid,text,integer,numeric,integer,jsonb,jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_offerwall_settle(text,text,text,uuid,text,integer,numeric,integer,jsonb,jsonb)
  TO service_role;

-- ── 5. Credit one player's held rewards that are due ─────────────────────
CREATE FUNCTION public.fn_offerwall_release_due_holds(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $fn$
DECLARE
  v_row public.offerwall_ledger%ROWTYPE;
  v_balance bigint;
  v_released jsonb := '[]'::jsonb;
BEGIN
  -- The lock fn_offerwall_settle takes first, so a release, a reversal and a
  -- second release of the same player run one after another.
  SELECT coalesce(diamonds, 0) INTO v_balance
    FROM public.profiles
   WHERE id = p_user_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'status', 'unknown_user', 'released', v_released);
  END IF;

  FOR v_row IN
    SELECT *
      FROM public.offerwall_ledger
     WHERE user_id = p_user_id
       AND kind = 'credit'
       AND status = 'held'
       AND release_at <= now()
     ORDER BY release_at, id
     FOR UPDATE
  LOOP
    v_balance := v_balance + v_row.diamonds;
    INSERT INTO public.diamond_transactions (
      user_id, amount, transaction_type, type, description,
      balance_after, reference_id, metadata
    ) VALUES (
      p_user_id, v_row.diamonds, 'offerwall_reward', 'offerwall_reward',
      'Offerwall reward from ' || v_row.provider,
      v_balance, 'offerwall:' || v_row.provider || ':' || v_row.transaction_id || ':credit',
      jsonb_build_object(
        'provider', v_row.provider,
        'transaction_id', v_row.transaction_id,
        'payout_usd', v_row.payout_usd,
        'held_since', v_row.created_at
      )
    );
    UPDATE public.profiles
       SET diamonds = v_balance,
           diamond_balance = v_balance,
           updated_at = now()
     WHERE id = p_user_id;
    UPDATE public.offerwall_ledger
       SET status = 'credited'
     WHERE id = v_row.id;
    v_released := v_released || jsonb_build_array(jsonb_build_object(
      'provider', v_row.provider,
      'transaction_id', v_row.transaction_id,
      'offer_id', v_row.raw_payload->>'offerId',
      'diamonds', v_row.diamonds
    ));
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'released', v_released);
END
$fn$;
REVOKE ALL ON FUNCTION public.fn_offerwall_release_due_holds(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_offerwall_release_due_holds(uuid) TO service_role;

COMMIT;

-- =======================================================================
-- ROLLBACK (Tier 3: paste into a new _revert_ migration file to undo)
-- =======================================================================
-- Revert the code first. Then pay what is held, so nobody loses a reward, and
-- put the old settle body back. The inbox and release_at may stay: the old body
-- does not read them.
-- BEGIN;
-- UPDATE public.offerwall_ledger SET release_at = now() WHERE status = 'held';
-- SELECT public.fn_offerwall_release_due_holds(user_id)
--   FROM (SELECT DISTINCT user_id FROM public.offerwall_ledger WHERE status = 'held' ORDER BY user_id) held;
-- DO $revert$
-- BEGIN
--   EXECUTE replace(
--     pg_get_functiondef('public.fn_offerwall_settle(text,text,text,uuid,text,integer,numeric,integer,jsonb,jsonb)'::regprocedure),
--     'ELSIF v_award >= 5000 AND NOT EXISTS (', 'ELSIF false AND NOT EXISTS (');
-- END
-- $revert$;
-- COMMIT;
