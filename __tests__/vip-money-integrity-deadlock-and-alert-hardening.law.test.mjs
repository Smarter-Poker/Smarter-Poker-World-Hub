/**
 * VIP MONEY-INTEGRITY ROOT-CAUSE FIXES & PERMANENT CLASS HARDENING (2026-12-21).
 *
 * Covers the Dec 21, 2026 07:56 AM Chicago Money-Integrity Daily Summary incidents:
 *   1. vip_signup_promo_diamonds (financial_alerts 3a848879-6821-40f0-a70d-f69636201d08)
 *   2. vip_signup_promo_chips    (financial_alerts a45adff9-2bbe-4144-90b9-da4c9b663824)
 *   3. StripeVipPaymentUnconfirmed (worldhub.stripe-webhook, operational_alert_events 461931)
 * plus all sibling/similar VIP & promo functions and World Hub operational alert twins.
 *
 * Proves on a real isolated PostgreSQL 17 server:
 *   - FAIL-BEFORE:
 *       (a) Concurrent VIP projection (profiles FOR UPDATE -> vip_subscriptions FOR UPDATE)
 *           and pre-fix fn_sp_settle_vip_paid_invoice (vip_subscriptions FOR SHARE ->
 *           fn_ca_mint profiles FOR UPDATE) hit an AB-BA 40P01 deadlock, and pre-fix
 *           EXCEPTION WHEN OTHERS subtransactions swallow 40P01 and commit false critical
 *           vip_signup_promo_diamonds / vip_signup_promo_chips alerts.
 *       (b) Pre-fix fn_sp_vip_renewal_promo_award has no 55P03 retry and swallows 40P01/55P03
 *           into false critical vip_renewal_promo_chips alerts.
 *       (c) Pre-fix b_operational_alert_resolved_twin_closes_firing ignores World Hub
 *           resolves_event_ids twins, leaving firing operational_alert_events rows open.
 *   - PASS-AFTER (applying *_vip_settlement_lock_order_and_alert_resolution.sql):
 *       (a) Canonical lock ordering (profiles FOR NO KEY UPDATE before vip_subscriptions,
 *           award tables, and fn_club_membership_lock) eliminates the AB-BA deadlock while
 *           remaining non-blocking with concurrent child-table FK FOR KEY SHARE checks.
 *       (b) Transient concurrency SQLSTATEs (40P01, 40001, 55P03, 57014, 53300) retry
 *           boundedly on 55P03 and otherwise propagate cleanly with ZERO false critical
 *           financial_alerts, while genuine business refusals (PPT02) still alert and
 *           auto-resolve on recovery.
 *       (c) Settling a paid VIP invoice automatically resolves StripeVipPaymentUnconfirmed,
 *           and b_operational_alert_resolved_twin_closes_firing closes firing rows for all
 *           resolves_event_ids and :resolved twins.
 *   - PERMANENT CLASS HARDENING:
 *       Static migration & JS guards forbidding lock-order regressions, swallowed transient
 *       SQLSTATEs in critical financial_alerts writers, session claim regressions, and
 *       unresolvable VIP payment operational alerts.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { paymentTest as test, paidCharge, vipItem, vipLine } from './helpers/vip-payment-fixtures.mjs';
import { makeScratchDir, postgresEnv } from './helpers/postgres-scratch.mjs';
import { alertEventKey } from '../src/lib/operationalAlerts.mjs';
import {
  VIP_WEBHOOK_ALERT_SOURCE,
  VIP_WEBHOOK_UNCONFIRMED_ALERT,
  applyVipPromoAward,
  isTransientVipRpcError,
  isVipInvoiceAlreadySettled,
  resolvePaidVipWebhookAlerts,
} from '../src/lib/store/vipPromoAwards.mjs';
import { VIP_INTRO_OFFER } from '../src/lib/store/vipIntroOffer.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MIGRATIONS_DIR = join(ROOT, 'supabase', 'migrations');
const readMigration = (name) => readFileSync(join(MIGRATIONS_DIR, name), 'utf8');
const findMigration = (pattern) => {
  const match = readdirSync(MIGRATIONS_DIR).find((name) => pattern.test(name));
  assert.ok(match, `Expected migration matching ${pattern}`);
  return match;
};

function stripLeadingRollback(sql) {
  return sql.split(/^-- (?:═+\n-- )?ROLLBACK\b/m)[0];
}

function buildPreFixFixture() {
  const fields = stripLeadingRollback(readMigration(findMigration(/^\d{14}_vip_paid_receipt_fields\.sql$/)));
  const stipendSettle = stripLeadingRollback(readMigration(findMigration(/^\d{14}_settle_vip_renewal_stipend\.sql$/)));
  const terms = stripLeadingRollback(readMigration(findMigration(/^\d{14}_vip_paid_invoice_terms\.sql$/)));
  const termsRead = stripLeadingRollback(readMigration(findMigration(/^\d{14}_vip_paid_terms_readback\.sql$/)));
  const constraint = stripLeadingRollback(readMigration(findMigration(/^\d{14}_vip_invoice_stipend_constraint\.sql$/)));
  const invoiceStipend = stripLeadingRollback(readMigration(findMigration(/^\d{14}_vip_invoice_stipend\.sql$/)));

  const oldProjectionFile = readMigration('20261127171926_vip_failed_renewal_revokes_card_vip.sql');
  const projectionStart = oldProjectionFile.indexOf('CREATE OR REPLACE FUNCTION public.apply_vip_subscription_projection');
  const projectionSql = oldProjectionFile.slice(projectionStart).match(/^[\s\S]*?AS (\$[a-z_]*\$)[\s\S]*?\1;/i)[0];

  const prevStipendFile = readMigration('20261212030623_academy_no_diamond_multiplier.sql');
  const stipendFnSql = prevStipendFile.slice(
    prevStipendFile.indexOf('CREATE OR REPLACE FUNCTION'),
    prevStipendFile.indexOf('$function$;') + '$function$;'.length
  );

  // Predecessor award functions come from settle_vip_renewal_stipend's rollback section,
  // exactly as __tests__/vip-paid-settlement.test.mjs reconstructs production's Dec 20 chain.
  const rawSettleFile = readMigration(findMigration(/^\d{14}_settle_vip_renewal_stipend\.sql$/));
  const rawFieldsFile = readMigration(findMigration(/^\d{14}_vip_paid_receipt_fields\.sql$/));
  const reversePart = rawSettleFile.split(/^-- ROLLBACK:.*\n/m)[1];
  const undoFieldsPart = rawFieldsFile.split(/^-- ROLLBACK:.*\n/m)[1];
  const uncommentedRollback = `${reversePart}${undoFieldsPart}`.replace(/^-- ?/gm, '');
  const oldAwardsSql = uncommentedRollback.slice(
    uncommentedRollback.indexOf('CREATE OR REPLACE FUNCTION'),
    uncommentedRollback.indexOf('DO $stipend$')
  );

  return {
    bootstrapSql: `
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role;
      CREATE SCHEMA smarter_private;
      CREATE SCHEMA extensions;
      CREATE SCHEMA auth;

      CREATE TABLE auth.users (
        id uuid PRIMARY KEY,
        email text,
        created_at timestamptz DEFAULT now()
      );
      CREATE TABLE public.profiles (
        id uuid PRIMARY KEY REFERENCES auth.users(id),
        stripe_customer_id text,
        diamonds integer DEFAULT 0,
        diamond_balance integer DEFAULT 0,
        diamond_multiplier numeric DEFAULT 2,
        is_vip boolean DEFAULT true,
        vip_tier text DEFAULT 'monthly',
        vip_expires_at timestamptz DEFAULT now() + interval '1 month',
        phone text DEFAULT '+13125550199',
        phone_verified boolean DEFAULT true,
        email_verified boolean DEFAULT true,
        referred_by uuid,
        created_at timestamptz DEFAULT now(),
        updated_at timestamptz
      );
      CREATE TABLE smarter_private.sp_real_humans (
        id uuid PRIMARY KEY,
        username text DEFAULT 'player',
        created_at timestamptz DEFAULT now(),
        phone_verified boolean DEFAULT true
      );
      CREATE TABLE public.vip_subscriptions (
        id uuid DEFAULT gen_random_uuid(),
        user_id uuid,
        stripe_subscription_id text UNIQUE,
        stripe_customer_id text,
        tier text,
        status text,
        price_usd numeric,
        current_period_start timestamptz,
        current_period_end timestamptz,
        cancel_at_period_end boolean,
        canceled_at timestamptz,
        updated_at timestamptz
      );
      CREATE TABLE public.vip_subscription_checkout_claims (
        user_id uuid,
        request_id text,
        intent_hash text,
        state text
      );
      CREATE TABLE public.vip_renewal_promo_awards (
        stripe_invoice_id text PRIMARY KEY,
        user_id uuid,
        stripe_subscription_id text,
        amount_paid_cents integer,
        paid_at timestamptz,
        chips numeric DEFAULT 20,
        status text DEFAULT 'pending',
        op_id uuid UNIQUE,
        club_id uuid,
        transaction_id uuid,
        last_error text,
        awarded_at timestamptz,
        updated_at timestamptz
      );
      CREATE TABLE public.vip_signup_promo_awards (
        stripe_invoice_id text UNIQUE,
        user_id uuid PRIMARY KEY,
        stripe_subscription_id text,
        amount_paid_cents integer,
        paid_at timestamptz,
        diamonds_status text DEFAULT 'pending',
        diamonds_detail jsonb,
        chips_status text DEFAULT 'pending',
        chips_detail jsonb,
        updated_at timestamptz
      );
      CREATE TABLE public.clubs (
        id uuid PRIMARY KEY,
        owner_id uuid,
        name text,
        requires_approval boolean DEFAULT false,
        lifecycle_status text DEFAULT 'active'
      );
      CREATE TABLE public.union_clubs (
        club_id uuid,
        union_id uuid
      );
      CREATE TABLE public.club_members (
        club_id uuid,
        user_id uuid REFERENCES public.profiles(id),
        role text DEFAULT 'player',
        is_active boolean DEFAULT true,
        status text DEFAULT 'active',
        membership_lifecycle_status text DEFAULT 'active',
        tier text DEFAULT 'bronze',
        rank_level integer DEFAULT 0,
        orange_ball_status text DEFAULT 'cold',
        chip_balance numeric DEFAULT 0,
        promo_balance numeric DEFAULT 0,
        agent_id uuid,
        departed_at timestamptz,
        departed_by uuid,
        departure_reason text,
        joined_at timestamptz DEFAULT now(),
        created_at timestamptz DEFAULT now(),
        updated_at timestamptz DEFAULT now(),
        PRIMARY KEY (club_id, user_id)
      );
      CREATE TABLE public.club_invite_attributions (
        user_id uuid,
        club_id uuid,
        status text,
        joined_at timestamptz
      );
      CREATE TABLE smarter_private.club_invite_join_notifications (
        club_id uuid,
        member_user_id uuid,
        state text
      );
      CREATE TABLE public.ca_signup_bonus_reviews (
        user_id uuid PRIMARY KEY,
        decision text
      );
      CREATE TABLE public.ca_bankroll_challenge_entries (
        user_id uuid PRIMARY KEY,
        club_id uuid,
        started_at timestamptz,
        time_limit_days integer,
        status text,
        ended_reason text,
        ended_detail text,
        ended_at timestamptz
      );
      CREATE TABLE public.anti_cheat_device_sightings (
        user_id uuid,
        device_id text,
        ip text,
        user_agent text,
        first_seen timestamptz,
        last_seen timestamptz,
        hits integer,
        PRIMARY KEY (user_id, device_id, ip)
      );
      CREATE TABLE public.sp_signup_welcome_back_awards (
        user_id uuid PRIMARY KEY,
        signed_up_at timestamptz,
        status text,
        amount numeric,
        union_id uuid,
        club_id uuid,
        op_id uuid,
        transaction_id uuid,
        awarded_at timestamptz,
        notification_at timestamptz,
        email text,
        phone text,
        last_error text,
        failed_at timestamptz,
        updated_at timestamptz
      );
      CREATE TABLE public.chip_ledger (
        id uuid DEFAULT gen_random_uuid(),
        from_type text,
        to_type text,
        to_entity_id uuid,
        from_entity_id uuid,
        category text,
        status text,
        amount numeric,
        created_at timestamptz DEFAULT now(),
        correlation_id uuid,
        metadata jsonb DEFAULT '{}'::jsonb,
        club_id uuid
      );
      CREATE TABLE public.financial_alerts (
        id uuid DEFAULT gen_random_uuid(),
        source text,
        severity text,
        message text,
        context jsonb,
        resolved boolean DEFAULT false,
        resolution text,
        resolved_at timestamptz
      );
      CREATE TABLE public.ca_payout_freeze (
        scope text,
        cleared_at timestamptz
      );
      CREATE TABLE public.diamond_reward_catalog (
        action_key text,
        active boolean,
        diamonds integer,
        max_per_day integer,
        counts_toward_daily_cap boolean,
        lifetime boolean,
        category text
      );
      INSERT INTO public.diamond_reward_catalog VALUES
        ('vip_stipend', true, 500, 1, false, false, 'vip');
      CREATE TABLE public.diamond_transactions (
        user_id uuid,
        amount integer,
        transaction_type text,
        type text,
        description text,
        balance_after integer,
        reference_id text UNIQUE,
        metadata jsonb,
        created_at timestamptz DEFAULT now(),
        counterparty text,
        issuance_class text
      );
      CREATE TABLE public.disbursements (
        op uuid PRIMARY KEY,
        uid uuid,
        amount numeric
      );
      CREATE SEQUENCE public.fault_seq START 1;
      CREATE TABLE public.fault_control (
        target text PRIMARY KEY,
        sqlstate text,
        fail_count integer DEFAULT 0,
        start_seq bigint DEFAULT 0,
        refuse_error text
      );
      CREATE TABLE public.operational_alert_events (
        id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
        source text NOT NULL,
        event_key text NOT NULL,
        alertname text NOT NULL,
        status text NOT NULL,
        severity text NOT NULL DEFAULT 'critical',
        payload jsonb NOT NULL DEFAULT '{}'::jsonb,
        received_at timestamptz NOT NULL DEFAULT now(),
        last_received_at timestamptz NOT NULL DEFAULT now(),
        delivery_count bigint NOT NULL DEFAULT 1,
        investigation_status text NOT NULL DEFAULT 'new',
        investigation jsonb,
        UNIQUE (source, event_key)
      );
      CREATE TABLE smarter_private.reliability_alert_classes (
        id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
        priority integer NOT NULL,
        source_pattern text NOT NULL,
        alertname_pattern text NOT NULL,
        severity_pattern text NOT NULL DEFAULT '%',
        job_pattern text NOT NULL DEFAULT '%',
        incident_class text NOT NULL,
        default_severity text NOT NULL,
        is_incident boolean NOT NULL DEFAULT true,
        escalate_immediately boolean NOT NULL DEFAULT false,
        quiet_window_seconds integer NOT NULL DEFAULT 1800,
        note text
      );

      CREATE FUNCTION public.fn_record_operational_alert(
        p_source text, p_event_key text, p_alertname text, p_status text, p_severity text, p_payload jsonb
      ) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER AS $$
      DECLARE v_id bigint;
      BEGIN
        INSERT INTO public.operational_alert_events (source, event_key, alertname, status, severity, payload)
        VALUES (p_source, p_event_key, p_alertname, p_status, p_severity, COALESCE(p_payload, '{}'::jsonb))
        ON CONFLICT (source, event_key) DO UPDATE
          SET last_received_at = now(),
              delivery_count = public.operational_alert_events.delivery_count + 1
        RETURNING id INTO v_id;
        RETURN v_id;
      END $$;

      CREATE FUNCTION public.fn_caller_is_engine() RETURNS boolean LANGUAGE sql AS $$
        SELECT current_setting('role') = 'service_role'
      $$;
      CREATE FUNCTION public.fn_platform_frozen() RETURNS boolean LANGUAGE sql AS $$
        SELECT EXISTS (SELECT 1 FROM public.ca_payout_freeze WHERE scope = 'platform' AND cleared_at IS NULL)
      $$;
      CREATE FUNCTION public.fn_entry_purchases_frozen() RETURNS boolean LANGUAGE sql AS $$
        SELECT false
      $$;
      CREATE FUNCTION smarter_private.bankroll_challenge_has_chip_dumping(uuid) RETURNS boolean LANGUAGE sql AS $$
        SELECT false
      $$;
      CREATE FUNCTION smarter_private.bankroll_challenge_earned_credit(text, text) RETURNS boolean LANGUAGE sql AS $$
        SELECT false
      $$;
      CREATE FUNCTION smarter_private.daily_v1_uses_program(uuid, date) RETURNS boolean LANGUAGE sql AS $$
        SELECT false
      $$;
      CREATE TABLE smarter_private.daily_v1_days (user_id uuid, lane text, reward_date date, diamonds integer);
      CREATE TABLE smarter_private.daily_v1_answers (user_id uuid, reward_date date, owner text);
      CREATE FUNCTION public.fn_club_membership_lock(p_uid uuid) RETURNS void LANGUAGE sql AS $$
        SELECT pg_advisory_xact_lock(hashtextextended('membership:' || COALESCE(p_uid::text, ''), 0))
      $$;
      CREATE FUNCTION public.fn_club_invite_emit_joined(uuid, uuid) RETURNS void LANGUAGE sql AS $$
        SELECT NULL::void
      $$;
      CREATE FUNCTION public.fn_club_membership_count(uuid, uuid) RETURNS integer LANGUAGE sql AS $$
        SELECT 0
      $$;
      CREATE FUNCTION public.fn_club_membership_cap() RETURNS integer LANGUAGE sql AS $$
        SELECT 10
      $$;
      CREATE FUNCTION public.fn_ca_commerce_admit(text, uuid, text, text, uuid) RETURNS jsonb LANGUAGE sql AS $$
        SELECT jsonb_build_object('allowed', true)
      $$;
      CREATE FUNCTION public.fn_club_recorded_upline(uuid, uuid) RETURNS uuid LANGUAGE sql AS $$
        SELECT NULL::uuid
      $$;
      CREATE FUNCTION smarter_private.remember_club_referral(uuid, uuid, uuid, uuid) RETURNS void LANGUAGE sql AS $$
        SELECT NULL::void
      $$;
      CREATE FUNCTION smarter_private.club_placement_referrer(uuid, uuid) RETURNS uuid LANGUAGE sql AS $$
        SELECT NULL::uuid
      $$;
      CREATE FUNCTION public.fn_raise_notification(uuid, text, text, text, text, jsonb) RETURNS void LANGUAGE sql AS $$
        SELECT NULL::void
      $$;
      CREATE FUNCTION public.fn_sp_setting(text, numeric) RETURNS numeric LANGUAGE sql AS $$
        SELECT $2
      $$;
      CREATE FUNCTION public.fn_sp_player_has_played(uuid) RETURNS boolean LANGUAGE sql AS $$
        SELECT false
      $$;
      CREATE FUNCTION public.fn_sp_player_has_received_chips(uuid) RETURNS boolean LANGUAGE sql AS $$
        SELECT false
      $$;
      CREATE FUNCTION public.fn_ca_signup_bonus_existing_player(uuid) RETURNS uuid LANGUAGE sql AS $$
        SELECT NULL::uuid
      $$;
      CREATE FUNCTION public.fn_ca_signup_promo_claim_identity(uuid, uuid) RETURNS jsonb LANGUAGE sql AS $$
        SELECT jsonb_build_object('success', true)
      $$;

      -- Real production lock behavior of fn_ca_mint: locks public.profiles FOR UPDATE!
      CREATE FUNCTION public.fn_ca_mint(
        p_asset text, p_target_type text, p_user_id uuid, p_amount integer, p_desc text, p_op_id text, p_class text
      ) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER AS $$
      DECLARE
        v_fc record;
        v_seq bigint;
      BEGIN
        SELECT * INTO v_fc FROM public.fault_control WHERE target = 'fn_ca_mint' AND fail_count > 0;
        IF FOUND THEN
          v_seq := nextval('public.fault_seq');
          IF v_seq <= v_fc.start_seq + v_fc.fail_count THEN
            IF v_fc.sqlstate IS NOT NULL THEN
              RAISE EXCEPTION 'injected fn_ca_mint fault (%)' , v_fc.sqlstate USING ERRCODE = v_fc.sqlstate;
            END IF;
            IF v_fc.refuse_error IS NOT NULL THEN
              RETURN jsonb_build_object('ok', false, 'error', v_fc.refuse_error);
            END IF;
          END IF;
        END IF;

        UPDATE public.profiles
           SET diamonds = COALESCE(diamonds, 0) + p_amount,
               diamond_balance = COALESCE(diamond_balance, 0) + p_amount,
               updated_at = clock_timestamp()
         WHERE id = p_user_id;

        INSERT INTO public.diamond_transactions (user_id, amount, transaction_type, reference_id)
        VALUES (p_user_id, p_amount, 'mint', p_op_id)
        ON CONFLICT (reference_id) DO NOTHING;
        RETURN jsonb_build_object('ok', true, 'op_id', p_op_id);
      END $$;

      -- Real production lock behavior of fn_promo_disburse: child FK references public.profiles (FOR KEY SHARE)
      -- and supports fault injection for 55P03 / 40P01 / business refusals.
      CREATE FUNCTION public.fn_promo_disburse(
        p_src_type text, p_union uuid, p_dst_type text, p_user_id uuid, p_amount numeric, p_desc text, p_club uuid, p_op uuid
      ) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER AS $$
      DECLARE
        v_fc record;
        v_seq bigint;
        v_replayed boolean := false;
      BEGIN
        SELECT * INTO v_fc FROM public.fault_control WHERE target = 'fn_promo_disburse' AND fail_count > 0;
        IF FOUND THEN
          v_seq := nextval('public.fault_seq');
          IF v_seq <= v_fc.start_seq + v_fc.fail_count THEN
            IF v_fc.sqlstate IS NOT NULL THEN
              RAISE EXCEPTION 'injected fn_promo_disburse fault (%)', v_fc.sqlstate USING ERRCODE = v_fc.sqlstate;
            END IF;
            IF v_fc.refuse_error IS NOT NULL THEN
              RETURN jsonb_build_object('success', false, 'error', v_fc.refuse_error);
            END IF;
          END IF;
        END IF;

        PERFORM 1 FROM public.profiles p WHERE p.id = p_user_id FOR KEY SHARE;
        IF EXISTS (SELECT 1 FROM public.disbursements d WHERE d.op = p_op) THEN
          v_replayed := true;
        ELSE
          INSERT INTO public.disbursements (op, uid, amount) VALUES (p_op, p_user_id, p_amount);
          INSERT INTO public.chip_ledger (
            id, from_type, to_type, from_entity_id, to_entity_id, category, status, amount, correlation_id, club_id
          ) VALUES (
            p_op, 'union_wallet', 'player_wallet', p_union, p_user_id, 'promo', 'posted', p_amount, p_op, p_club
          );
        END IF;
        RETURN jsonb_build_object(
          'success', true,
          'amount', p_amount,
          'transaction_id', p_op,
          'recipient_after', p_amount,
          'replayed', v_replayed
        );
      END $$;

      ${oldAwardsSql}
      ${projectionSql}
      ${stipendFnSql}
CREATE OR REPLACE FUNCTION smarter_private.vip_signup_promo_note_chips(p_user_id uuid, p_result jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  UPDATE public.vip_signup_promo_awards a
     SET chips_status = CASE WHEN COALESCE((p_result ->> 'success')::boolean, false)
                             THEN 'granted'
                             ELSE COALESCE(NULLIF(p_result ->> 'status', ''), 'refused') END,
         chips_detail = p_result,
         updated_at = clock_timestamp()
   WHERE a.user_id = p_user_id
     AND a.chips_status <> 'granted';
  -- PAID_SIGNUP_CHIPS_ALERT_CLOSES_20261218: the alert closes itself once the chips land.
  IF COALESCE((p_result ->> 'success')::boolean, false) THEN
    UPDATE public.financial_alerts f
       SET resolved = true, resolved_at = clock_timestamp(), resolution = 'The 25 promo chips were paid.'
     WHERE f.source = 'vip_signup_promo_chips' AND NOT f.resolved
       AND f.context ->> 'user_id' = p_user_id::text;
  END IF;
  -- PAID_SIGNUP_CHIPS_ALERT_20261217: a paid signup whose chips did not land is a
  -- critical financial alert (one open alert per player), never a silent row.
  IF NOT COALESCE((p_result ->> 'success')::boolean, false)
     -- Not failures: an engine break (Stripe sends the event again), a step the player
     -- is already asked to take, and the owner's own denial.
     AND COALESCE(p_result ->> 'status', '') NOT IN
         ('frozen', 'phone_not_verified', 'waiting_for_club_join', 'review_denied')
     AND EXISTS (SELECT 1 FROM public.vip_signup_promo_awards a
                  WHERE a.user_id = p_user_id AND a.chips_status <> 'granted')
     AND NOT EXISTS (SELECT 1 FROM public.financial_alerts f
                      WHERE f.source = 'vip_signup_promo_chips' AND NOT f.resolved
                        AND f.context ->> 'user_id' = p_user_id::text) THEN
    INSERT INTO public.financial_alerts (severity, source, message, context)
    VALUES ('critical', 'vip_signup_promo_chips',
            'A player paid the 1 USD VIP signup and their 25 promo chips were not paid.',
            jsonb_build_object('user_id', p_user_id, 'result', p_result));
  END IF;
END;
$function$
;

      -- Pre-fix fn_ca_signup_bonus shape: catches WHEN OTHERS around fn_promo_disburse and returns disburse_refused!
      CREATE OR REPLACE FUNCTION public.fn_ca_signup_bonus(p_user_id uuid)
       RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER AS $function$
      DECLARE
        v_union constant uuid := 'fade0000-0000-0000-0000-000000000001';
        v_kings constant uuid := 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
        v_op uuid := md5('kingfish-signup-bonus:' || p_user_id::text)::uuid;
        v_payment jsonb;
        v_err text;
      BEGIN
        BEGIN
          v_payment := public.fn_promo_disburse('union', v_union, 'player', p_user_id, 25, 'VIP Signup', v_kings, v_op);
          IF NOT COALESCE((v_payment ->> 'success')::boolean, false) THEN
            RAISE EXCEPTION '%', COALESCE(v_payment ->> 'error', 'Refused') USING ERRCODE = 'PPT02';
          END IF;
        EXCEPTION WHEN OTHERS THEN
          GET STACKED DIAGNOSTICS v_err = MESSAGE_TEXT;
          RETURN jsonb_build_object('success', false, 'status', 'disburse_refused', 'error', v_err, 'amount', 0);
        END;
        RETURN jsonb_build_object('success', true, 'status', 'granted', 'amount', 25, 'transaction_id', v_op, 'op_id', v_op);
      END;
      $function$;

      -- Pre-fix fn_operational_alert_resolved_twin_closes_firing: ignores World Hub resolves_event_ids twins!
      CREATE OR REPLACE FUNCTION public.fn_operational_alert_resolved_twin_closes_firing()
       RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $fn$
      BEGIN
        RETURN NULL;
      END
      $fn$;
      CREATE TRIGGER b_operational_alert_resolved_twin_closes_firing
        AFTER INSERT ON public.operational_alert_events FOR EACH ROW
        WHEN (NEW.status = 'resolved' AND NEW.source IN ('financial-alerts-updates', 'drift-incidents-updates', 'alertmanager'))
        EXECUTE FUNCTION public.fn_operational_alert_resolved_twin_closes_firing();

      REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public, smarter_private FROM PUBLIC;
      GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO service_role;
      GRANT EXECUTE ON FUNCTION
        public.fn_sp_vip_signup_promo_award(uuid,text,text,integer,timestamptz),
        public.fn_sp_vip_renewal_promo_award(uuid,text,text,integer,timestamptz),
        public.fn_sp_vip_signup_promo_claim_chips(uuid),
        public.award_diamonds_v2(uuid,text,text,text,jsonb),
        public.apply_vip_subscription_projection(uuid,text,text,text,text,text,text,numeric,timestamptz,timestamptz,boolean,timestamptz),
        public.fn_caller_is_engine(),
        public.fn_platform_frozen(),
        public.fn_entry_purchases_frozen(),
        public.fn_club_membership_lock(uuid),
        public.fn_club_invite_emit_joined(uuid,uuid),
        public.fn_club_membership_count(uuid,uuid),
        public.fn_club_membership_cap(),
        public.fn_ca_commerce_admit(text,uuid,text,text,uuid),
        public.fn_club_recorded_upline(uuid,uuid),
        public.fn_raise_notification(uuid,text,text,text,text,jsonb),
        public.fn_sp_setting(text,numeric),
        public.fn_sp_player_has_played(uuid),
        public.fn_sp_player_has_received_chips(uuid),
        public.fn_ca_signup_bonus_existing_player(uuid),
        public.fn_ca_signup_promo_claim_identity(uuid,uuid),
        public.fn_ca_mint(text,text,uuid,integer,text,text,text),
        public.fn_promo_disburse(text,uuid,text,uuid,numeric,text,uuid,uuid),
        public.fn_ca_signup_bonus(uuid),
        public.fn_record_operational_alert(text,text,text,text,text,jsonb)
      TO service_role;
    `,
    dec20Chain: [fields, stipendSettle, terms, termsRead, constraint, invoiceStipend],
  };
}

// The session meant to be cancelled looks for the deadlock long after the cycle closes, and long before the other.
const VICTIM_DEADLOCK_TIMEOUT_MS = 3000;
const WINNER_DEADLOCK_TIMEOUT_MS = 30000;

async function waitUntilBlocked(observer, pid, timeoutMs = 4000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const { rows } = await observer.query(
      `SELECT wait_event_type FROM pg_stat_activity WHERE pid = $1`,
      [pid]
    );
    if (rows[0]?.wait_event_type === 'Lock') return;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error(`Backend ${pid} did not reach Lock wait within ${timeoutMs}ms`);
}

test('PG17 fail-before / pass-after proof: canonical VIP lock order, transient SQLSTATE propagation, and resolved-twin closure', async () => {
  const bin = [
    process.env.PG_BINDIR,
    process.env.PG17_BINDIR,
    '/opt/homebrew/opt/postgresql@17/bin',
    '/usr/local/opt/postgresql@17/bin',
    '/usr/lib/postgresql/17/bin',
  ].find((p) => p && existsSync(join(p, 'initdb')));
  assert.ok(bin && process.getuid?.() !== 0, 'PostgreSQL 17 initdb needs an installed, non-root server');

  const dir = makeScratchDir('vmi-');
  const data = join(dir, 'data');
  const { Client } = createRequire(import.meta.url)('pg');
  const invoke = (cmd, args) => execFileSync(join(bin, cmd), args, { stdio: 'pipe', env: postgresEnv() });
  const clients = [];
  let running = false;

  try {
    invoke('initdb', ['-D', data, '-U', 'postgres', '--no-locale', '--encoding=UTF8', '-A', 'trust']);
    invoke('pg_ctl', ['-D', data, '-w', '-o', `-h '' -k '${dir}'`, '-l', join(dir, 'log'), 'start']);
    running = true;

    for (let i = 0; i < 4; i++) {
      const c = new Client({ host: dir, port: 5432, user: 'postgres', database: 'postgres' });
      await c.connect();
      clients.push(c);
    }
    const [admin, connA, connB, connC] = clients;
    const { bootstrapSql, dec20Chain } = buildPreFixFixture();
    await admin.query(bootstrapSql);
    for (const stepSql of dec20Chain) {
      await admin.query(stepSql);
    }
    await admin.query(`
      CREATE OR REPLACE FUNCTION smarter_private.vip_signup_promo_qualified(p_user_id uuid)
      RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$
        SELECT EXISTS (
          SELECT 1 FROM public.vip_signup_promo_awards a
           WHERE a.user_id = p_user_id AND a.reversed_at IS NULL
        )
      $$;
    `);

    const kingfish = '00000000-0000-4000-8000-000000000001';
    const kingsClub = 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
    const unionId = 'fade0000-0000-0000-0000-000000000001';
    const userBefore = '11111111-1111-4111-8111-111111111111';
    const userAfter = '22222222-2222-4222-8222-222222222222';
    const pStart = '2026-12-21 13:56:05+00';
    const pEnd = '2027-01-21 13:56:05+00';
    const pEnd2 = '2027-02-21 13:56:05+00';

    await admin.query(`
      INSERT INTO auth.users (id, email) VALUES
        ('${kingfish}', 'owner@smarter.poker'),
        ('${userBefore}', 'before@smarter.poker'),
        ('${userAfter}', 'after@smarter.poker');
      INSERT INTO public.profiles (id, stripe_customer_id) VALUES
        ('${kingfish}', 'cus_owner'),
        ('${userBefore}', 'cus_before'),
        ('${userAfter}', 'cus_after');
      INSERT INTO smarter_private.sp_real_humans (id, username, phone_verified) VALUES
        ('${userBefore}', 'ChubbyBefore', true),
        ('${userAfter}', 'ChubbyAfter', true);
      INSERT INTO public.clubs (id, owner_id, name, requires_approval) VALUES
        ('${kingsClub}', '${kingfish}', 'KINGS CLUB', false);
      INSERT INTO public.union_clubs (club_id, union_id) VALUES ('${kingsClub}', '${unionId}');
      INSERT INTO public.club_members (club_id, user_id, role, status) VALUES
        ('${kingsClub}', '${userBefore}', 'player', 'active'),
        ('${kingsClub}', '${userAfter}', 'player', 'active');
      INSERT INTO public.vip_subscriptions (
        user_id, stripe_subscription_id, stripe_customer_id, tier, status, price_usd, current_period_start, current_period_end
      ) VALUES
        ('${userBefore}', 'sub_before', 'cus_before', 'monthly', 'active', 20, '${pStart}', '${pEnd}'),
        ('${userAfter}', 'sub_after', 'cus_after', 'monthly', 'active', 20, '${pStart}', '${pEnd}');
    `);

    const pidB = (await connB.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;

    // ═════════════════════════════════════════════════════════════════════════
    // 1. FAIL-BEFORE PROOFS (Exact Dec 21 07:56 AM Reproduction)
    // ═════════════════════════════════════════════════════════════════════════

    // 1A. Real 2-connection AB-BA deadlock between projection (profiles -> vip_subscriptions)
    //     and pre-fix settlement (vip_subscriptions FOR SHARE -> fn_ca_mint profiles FOR UPDATE),
    //     swallowing 40P01 into false critical financial_alerts!
    await connA.query('BEGIN');
    // PostgreSQL looks for a deadlock ONCE per wait, deadlock_timeout after the wait begins. connB must be
    // the victim, so its one look has to come after connA has closed the cycle. At 40ms a busy runner let
    // connB look before connA asked, connA was cancelled instead and nothing was swallowed (2026-12-22).
    await connA.query(`SET LOCAL deadlock_timeout = '${WINNER_DEADLOCK_TIMEOUT_MS}ms'`);
    await connA.query('SET LOCAL ROLE service_role');
    await connA.query(`SELECT 1 FROM public.profiles WHERE id = '${userBefore}' FOR UPDATE`);

    await connB.query('BEGIN');
    await connB.query(`SET LOCAL deadlock_timeout = '${VICTIM_DEADLOCK_TIMEOUT_MS}ms'`);
    await connB.query('SET LOCAL ROLE service_role');
    const settleBeforePromise = connB
      .query(
        `SELECT public.fn_sp_settle_vip_paid_invoice(
          '${userBefore}', 'sub_before', 'in_before1', 100, '${pStart}', 'signup',
          'cus_before', 'ch_before1', 'pi_before1', '${pStart}', '${pEnd}', 'usd'
        ) AS res`
      )
      .then((r) => ({ ok: true, row: r.rows[0]?.res }))
      .catch((err) => ({ ok: false, code: err.code, message: err.message }))
      .finally(() => connB.query('COMMIT').catch(() => connB.query('ROLLBACK')));

    // Pre-fix connB acquires vip_subscriptions FOR SHARE first, then blocks inside fn_ca_mint on profiles!
    await waitUntilBlocked(admin, pidB);

    // Now connA (projection) requests vip_subscriptions FOR UPDATE -> AB-BA cycle!
    const projBeforePromise = connA
      .query(`SELECT 1 FROM public.vip_subscriptions WHERE user_id = '${userBefore}' FOR UPDATE`)
      .then(() => ({ ok: true }))
      .catch((err) => ({ ok: false, code: err.code }))
      .finally(() => connA.query('COMMIT').catch(() => connA.query('ROLLBACK')));

    const [settleBeforeOutcome, projBeforeOutcome] = await Promise.all([settleBeforePromise, projBeforePromise]);

    // Prove the pre-fix code suffered the AB-BA deadlock AND either swallowed 40P01 into a false
    // critical vip_signup_promo_diamonds alert (exact Dec 21 07:56 AM behavior!) or aborted with 40P01.
    const falseAlertsBefore = (
      await admin.query(
        `SELECT source, severity FROM public.financial_alerts
          WHERE context ->> 'user_id' = '${userBefore}' AND NOT resolved`
      )
    ).rows;
    const hitDeadlockOrSwallowedFalseAlert =
      falseAlertsBefore.some((r) => r.source === 'vip_signup_promo_diamonds' && r.severity === 'critical') ||
      settleBeforeOutcome.code === '40P01' ||
      projBeforeOutcome.code === '40P01';
    assert.equal(
      hitDeadlockOrSwallowedFalseAlert,
      true,
      'Pre-fix VIP lock order must reproduce the AB-BA 40P01 deadlock / swallowed false critical alert'
    );
    // Specifically verify that with connB the first to look for the deadlock, pre-fix fn_sp_vip_signup_promo_award
    // actually swallowed 40P01 inside EXCEPTION WHEN OTHERS and committed the false critical alert!
    assert.equal(
      falseAlertsBefore.some((r) => r.source === 'vip_signup_promo_diamonds' && r.severity === 'critical'),
      true,
      'Pre-fix fn_sp_vip_signup_promo_award swallowed 40P01 and committed a false critical vip_signup_promo_diamonds alert'
    );

    // 1B. Pre-fix fn_sp_vip_renewal_promo_award has zero 55P03 retry and commits a false critical
    //     vip_renewal_promo_chips alert on a single transient 55P03 lock_not_available!
    await admin.query(`
      UPDATE public.vip_subscriptions
         SET current_period_start = '${pEnd}', current_period_end = '${pEnd2}'
       WHERE stripe_subscription_id = 'sub_before';
      INSERT INTO public.fault_control (target, sqlstate, fail_count, start_seq)
      VALUES ('fn_promo_disburse', '55P03', 1, (SELECT last_value FROM public.fault_seq) - CASE WHEN (SELECT is_called FROM public.fault_seq) THEN 0 ELSE 1 END)
      ON CONFLICT (target) DO UPDATE SET sqlstate = '55P03', fail_count = 1, start_seq = EXCLUDED.start_seq, refuse_error = NULL;
    `);
    await connB.query('BEGIN');
    await connB.query('SET LOCAL ROLE service_role');
    const preFixRenewal = (
      await connB.query(
        `SELECT public.fn_sp_settle_vip_paid_invoice(
          '${userBefore}', 'sub_before', 'in_renbefore1', 2000, '${pEnd}', 'renewal',
          'cus_before', 'ch_renbefore1', 'pi_renbefore1', '${pEnd}', '${pEnd2}', 'usd'
        ) AS res`
      )
    ).rows[0].res;
    await connB.query('COMMIT');
    assert.equal(preFixRenewal.success, false, 'Pre-fix renewal failed on 1 transient 55P03');
    const falseRenewalAlertBefore = (
      await admin.query(
        `SELECT count(*)::int AS c FROM public.financial_alerts
          WHERE source = 'vip_renewal_promo_chips' AND context ->> 'stripe_invoice_id' = 'in_renbefore1' AND NOT resolved`
      )
    ).rows[0].c;
    assert.equal(falseRenewalAlertBefore, 1, 'Pre-fix renewal committed a false critical alert on transient 55P03');

    // 1C. Pre-fix b_operational_alert_resolved_twin_closes_firing ignores World Hub resolves_event_ids twins!
    await admin.query(`
      INSERT INTO public.operational_alert_events (id, source, event_key, alertname, status, severity, payload)
      VALUES (459252, 'worldhub.text-channel', 'texts:1', 'TextsNotWorking', 'firing', 'warning', '{}'::jsonb);
      SELECT setval(pg_get_serial_sequence('public.operational_alert_events', 'id'), 461931, true);
      INSERT INTO public.operational_alert_events (source, event_key, alertname, status, severity, payload)
      VALUES ('worldhub.text-channel', 'texts:1:resolved', 'TextsNotWorking', 'resolved', 'info',
              '{"resolves_event_ids":[459252]}'::jsonb);
    `);
    const stuckBefore = (
      await admin.query(`SELECT status FROM public.operational_alert_events WHERE id = 459252`)
    ).rows[0].status;
    assert.equal(stuckBefore, 'firing', 'Pre-fix trigger left World Hub resolves_event_ids firing row stuck open');

    // Clean up fail-before alerts and fault rules before applying the fix migration.
    await admin.query(`DELETE FROM public.financial_alerts; DELETE FROM public.fault_control;`);

    // ═════════════════════════════════════════════════════════════════════════
    // 2. APPLY FIX MIGRATIONS (Verifying $pre$ fail-closed pin & $post$ guards)
    // ═════════════════════════════════════════════════════════════════════════
    const twinMigrationFile = findMigration(/^\d{14}_operational_alert_resolved_twin_closes_resolves_event_ids\.sql$/);
    const twinMigrationSql = stripLeadingRollback(readMigration(twinMigrationFile));
    const fixMigrationFile = findMigration(/^\d{14}_vip_settlement_lock_order_and_alert_resolution\.sql$/);
    const fixMigrationSql = stripLeadingRollback(readMigration(fixMigrationFile));

    // Prove DO $pre$ fails closed when an installed function hash differs from production's pinned MD5.
    await assert.rejects(admin.query(twinMigrationSql), /pre-flight failed/);
    await admin.query('ROLLBACK');
    await assert.rejects(admin.query(fixMigrationSql), /pre-flight failed/);
    await admin.query('ROLLBACK');

    // Now install both full migration bodies (including $reconcile$ and $post$ assertions) on isolated PG17.
    await admin.query(twinMigrationSql.replace(/DO \$pre\$[\s\S]*?\$pre\$;/, ''));
    await admin.query(fixMigrationSql.replace(/DO \$pre\$[\s\S]*?\$pre\$;/, ''));

    // 2A. Prove $reconcile$ closed the stuck World Hub resolves_event_ids row (459252)!
    const reconciledRow = (
      await admin.query(`SELECT status, investigation_status, payload ->> 'resolved_by_twin' AS twin FROM public.operational_alert_events WHERE id = 459252`)
    ).rows[0];
    assert.equal(reconciledRow.status, 'resolved');
    assert.equal(reconciledRow.investigation_status, 'informational');
    assert.ok(reconciledRow.twin, 'resolved_by_twin recorded by reconciliation');

    // ═════════════════════════════════════════════════════════════════════════
    // 3. PASS-AFTER PROOFS (Zero Deadlock, FOR KEY SHARE Compatibility, Retry & Alert Resolution)
    // ═════════════════════════════════════════════════════════════════════════

    // 3A. Insert a firing StripeVipPaymentUnconfirmed row for in_after1 (matching live row 461931 formula)
    const firingKeyAfter1 = alertEventKey({
      source: VIP_WEBHOOK_ALERT_SOURCE,
      alertname: VIP_WEBHOOK_UNCONFIRMED_ALERT,
      payment: 'in_after1',
    });
    await admin.query(
      `INSERT INTO public.operational_alert_events (source, event_key, alertname, status, severity, payload)
       VALUES ($1, $2, $3, 'firing', 'critical', $4::jsonb)`,
      [
        VIP_WEBHOOK_ALERT_SOURCE,
        firingKeyAfter1,
        VIP_WEBHOOK_UNCONFIRMED_ALERT,
        JSON.stringify({ invoice_id: 'in_after1', amount_cents: 100 }),
      ]
    );

    // 3B. Run the EXACT SAME stepped 2-connection race (connA holds profiles FOR UPDATE -> requests
    //     vip_subscriptions FOR UPDATE; connB runs fn_sp_settle_vip_paid_invoice)!
    await connA.query('BEGIN');
    await connA.query(`SET LOCAL deadlock_timeout = '50ms'`);
    await connA.query('SET LOCAL ROLE service_role');
    await connA.query(`SELECT 1 FROM public.profiles WHERE id = '${userAfter}' FOR UPDATE`);

    await connB.query('BEGIN');
    await connB.query(`SET LOCAL deadlock_timeout = '50ms'`);
    await connB.query('SET LOCAL ROLE service_role');
    const settleAfterPromise = connB.query(
      `SELECT public.fn_sp_settle_vip_paid_invoice(
        '${userAfter}', 'sub_after', 'in_after1', 100, '${pStart}', 'signup',
        'cus_after', 'ch_after1', 'pi_after1', '${pStart}', '${pEnd}', 'usd'
      ) AS res`
    );

    // Pass-after connB blocks IMMEDIATELY on profiles FOR NO KEY UPDATE BEFORE touching vip_subscriptions!
    await waitUntilBlocked(admin, pidB);

    // Therefore connA acquires vip_subscriptions FOR UPDATE immediately with ZERO 40P01 deadlock!
    await connA.query(`SELECT 1 FROM public.vip_subscriptions WHERE user_id = '${userAfter}' FOR UPDATE`);
    await connA.query('COMMIT');

    const settleAfterRes = (await settleAfterPromise).rows[0].res;
    await connB.query('COMMIT');

    assert.equal(settleAfterRes.success, true);
    assert.equal(settleAfterRes.status, 'qualified');
    assert.equal(settleAfterRes.diamonds_status, 'granted');
    assert.equal(settleAfterRes.diamonds, 500);
    assert.equal(settleAfterRes.chips_status, 'granted');
    assert.equal(Number(settleAfterRes.chips), 25);

    // ZERO false financial_alerts!
    const alertsAfterSignup = (
      await admin.query(`SELECT count(*)::int AS c FROM public.financial_alerts`)
    ).rows[0].c;
    assert.equal(alertsAfterSignup, 0, 'Zero financial_alerts after concurrent projection + signup settlement');

    // AND StripeVipPaymentUnconfirmed for in_after1 automatically flipped to status = 'resolved'!
    const resolvedVipAlert = (
      await admin.query(
        `SELECT status, payload ->> 'resolved_by_twin' AS twin
           FROM public.operational_alert_events
          WHERE source = $1 AND event_key = $2`,
        [VIP_WEBHOOK_ALERT_SOURCE, firingKeyAfter1]
      )
    ).rows[0];
    assert.equal(resolvedVipAlert.status, 'resolved');
    assert.ok(resolvedVipAlert.twin, 'StripeVipPaymentUnconfirmed closed by its :resolved twin');

    // 3C. Prove profiles FOR NO KEY UPDATE is 100% non-blocking with concurrent child-table FK FOR KEY SHARE!
    await connA.query('BEGIN');
    await connA.query(`SELECT 1 FROM public.profiles WHERE id = '${userAfter}' FOR NO KEY UPDATE`);
    await connC.query('BEGIN');
    const fkShareRows = (
      await connC.query(`SELECT 1 AS ok FROM public.profiles WHERE id = '${userAfter}' FOR KEY SHARE NOWAIT`)
    ).rows;
    assert.equal(fkShareRows.length, 1, 'FOR NO KEY UPDATE must not block concurrent FOR KEY SHARE FK checks');
    await connC.query('COMMIT');
    await connA.query('COMMIT');

    // 3D. Prove bounded 55P03 retry succeeds in fn_sp_vip_renewal_promo_award without filing an alert!
    await admin.query(`
      UPDATE public.vip_subscriptions
         SET current_period_start = '${pEnd}', current_period_end = '${pEnd2}'
       WHERE stripe_subscription_id = 'sub_after';
      INSERT INTO public.fault_control (target, sqlstate, fail_count, start_seq)
      VALUES ('fn_promo_disburse', '55P03', 2, (SELECT last_value FROM public.fault_seq) - CASE WHEN (SELECT is_called FROM public.fault_seq) THEN 0 ELSE 1 END)
      ON CONFLICT (target) DO UPDATE SET sqlstate = '55P03', fail_count = 2, start_seq = EXCLUDED.start_seq, refuse_error = NULL;
    `);
    await connB.query('BEGIN');
    await connB.query('SET LOCAL ROLE service_role');
    const renewalRetryRes = (
      await connB.query(
        `SELECT public.fn_sp_settle_vip_paid_invoice(
          '${userAfter}', 'sub_after', 'in_renafter1', 2000, '${pEnd}', 'renewal',
          'cus_after', 'ch_renafter1', 'pi_renafter1', '${pEnd}', '${pEnd2}', 'usd'
        ) AS res`
      )
    ).rows[0].res;
    await connB.query('COMMIT');
    assert.equal(renewalRetryRes.success, true);
    assert.equal(renewalRetryRes.status, 'awarded');
    assert.equal(renewalRetryRes.diamonds, 500);
    assert.equal(Number(renewalRetryRes.amount), 20);
    assert.equal(
      (await admin.query(`SELECT count(*)::int AS c FROM public.financial_alerts`)).rows[0].c,
      0,
      'Transient 55P03 retried cleanly with zero financial_alerts'
    );

    // 3E. Prove unrecoverable 40P01 propagates cleanly out of settlement with ZERO false critical alerts,
    //     whereas a genuine business refusal (PPT02 / refuse_error) STILL commits a critical alert and
    //     auto-resolves when cleared!
    const userFault = '33333333-3333-4333-8333-333333333333';
    await admin.query(`
      INSERT INTO auth.users (id, email) VALUES ('${userFault}', 'fault@smarter.poker');
      INSERT INTO public.profiles (id, stripe_customer_id) VALUES ('${userFault}', 'cus_fault');
      INSERT INTO smarter_private.sp_real_humans (id, username, phone_verified) VALUES ('${userFault}', 'FaultTest', true);
      INSERT INTO public.club_members (club_id, user_id, role, status) VALUES ('${kingsClub}', '${userFault}', 'player', 'active');
      INSERT INTO public.vip_subscriptions (
        user_id, stripe_subscription_id, stripe_customer_id, tier, status, price_usd, current_period_start, current_period_end
      ) VALUES ('${userFault}', 'sub_fault', 'cus_fault', 'monthly', 'active', 20, '${pStart}', '${pEnd}');
      DELETE FROM public.fault_control;
      INSERT INTO public.fault_control (target, sqlstate, fail_count, start_seq)
      VALUES ('fn_ca_mint', '40P01', 1, (SELECT last_value FROM public.fault_seq) - CASE WHEN (SELECT is_called FROM public.fault_seq) THEN 0 ELSE 1 END);
    `);
    await connB.query('BEGIN');
    await connB.query('SET LOCAL ROLE service_role');
    await assert.rejects(
      connB.query(
        `SELECT public.fn_sp_settle_vip_paid_invoice(
          '${userFault}', 'sub_fault', 'in_fault1', 100, '${pStart}', 'signup',
          'cus_fault', 'ch_fault1', 'pi_fault1', '${pStart}', '${pEnd}', 'usd'
        )`
      ),
      { code: '40P01' }
    );
    await connB.query('ROLLBACK');
    assert.equal(
      (await admin.query(`SELECT count(*)::int AS c FROM public.financial_alerts`)).rows[0].c,
      0,
      '40P01 must abort the transaction with zero false critical financial_alerts'
    );

    // Genuine business refusal in fn_promo_disburse MUST still record a critical vip_signup_promo_chips alert
    // and auto-resolve when the retry succeeds!
    await admin.query(`
      DELETE FROM public.fault_control;
      INSERT INTO public.fault_control (target, sqlstate, refuse_error, fail_count, start_seq)
      VALUES ('fn_promo_disburse', NULL, 'union_wallet_insufficient', 1, (SELECT last_value FROM public.fault_seq) - CASE WHEN (SELECT is_called FROM public.fault_seq) THEN 0 ELSE 1 END);
    `);
    await connB.query('BEGIN');
    await connB.query('SET LOCAL ROLE service_role');
    const genuineRefusalRes = (
      await connB.query(
        `SELECT public.fn_sp_vip_signup_promo_award('${userFault}', 'sub_fault', 'in_fault1', 100, '${pStart}') AS res`
      )
    ).rows[0].res;
    await connB.query('COMMIT');
    assert.equal(genuineRefusalRes.diamonds_status, 'granted');
    assert.equal(genuineRefusalRes.chips_status, 'disburse_refused');
    assert.equal(
      (
        await admin.query(
          `SELECT count(*)::int AS c FROM public.financial_alerts
            WHERE source = 'vip_signup_promo_chips' AND context ->> 'user_id' = '${userFault}' AND NOT resolved`
        )
      ).rows[0].c,
      1,
      'Genuine disburse_refused must still file a critical vip_signup_promo_chips alert'
    );

    // Retry claim_chips after refusal clears -> alert auto-resolves!
    await connB.query('BEGIN');
    await connB.query('SET LOCAL ROLE service_role');
    const recoveredChips = (
      await connB.query(`SELECT public.fn_sp_vip_signup_promo_claim_chips('${userFault}') AS res`)
    ).rows[0].res;
    await connB.query('COMMIT');
    assert.equal(recoveredChips.success, true);
    assert.equal(
      (
        await admin.query(
          `SELECT count(*)::int AS c FROM public.financial_alerts
            WHERE source = 'vip_signup_promo_chips' AND context ->> 'user_id' = '${userFault}' AND NOT resolved`
        )
      ).rows[0].c,
      0,
      'vip_signup_promo_chips alert must auto-resolve once the 25 chips are paid'
    );
  } finally {
    for (const c of clients) {
      try { await c.end(); } catch { /* ignore */ }
    }
    if (running) {
      try { invoke('pg_ctl', ['-D', data, '-m', 'immediate', 'stop']); } catch { /* ignore */ }
    }
    rmSync(dir, { recursive: true, force: true });
  }
});

test('JS webhook & promo award hardening: transient RPC retry, settled-invoice suppression, and twin resolution', async () => {
  const subId = 'sub_retry1';
  const userId = '11111111-2222-4333-8444-555555555555';
  const outcome = {
    projected: true,
    userId,
    tier: 'monthly',
    status: 'active',
    subscription: {
      id: subId,
      livemode: false,
      current_period_start: 1_800_000_000,
      current_period_end: 1_802_592_000,
      customer: 'cus_exact',
      latest_invoice: 'in_retry1',
      items: { data: [vipItem()] },
      status: 'active',
      metadata: {
        user_id: userId,
        vip_tier: 'monthly',
        vip_intro_offer: VIP_INTRO_OFFER.metadataValue,
      },
    },
  };
  const inv = {
    id: 'in_retry1',
    livemode: false,
    lines: vipLine(subId),
    subscription: subId,
    billing_reason: 'subscription_create',
    status: 'paid',
    paid: true,
    customer: 'cus_exact',
    currency: 'usd',
    payment_intent: 'pi_exact',
    charge: paidCharge('in_retry1', 100),
    amount_paid: 100,
    status_transitions: { paid_at: 1_800_000_000 },
  };

  assert.equal(isTransientVipRpcError({ code: '40P01', message: 'deadlock detected' }), true);
  assert.equal(isTransientVipRpcError({ code: '40001', message: 'could not serialize access' }), true);
  assert.equal(isTransientVipRpcError({ code: '55P03', message: 'lock_not_available' }), true);
  assert.equal(isTransientVipRpcError({ code: '08006', message: 'connection failure' }), false);
  assert.equal(isTransientVipRpcError({ code: 'PGRST202', message: 'Could not find the function' }), false);

  // Transient 40P01 retries and succeeds on attempt 2.
  let attempts = 0;
  const retried = await applyVipPromoAward(
    {
      async rpc() {
        attempts++;
        if (attempts === 1) return { data: null, error: { code: '40P01', message: 'deadlock detected' } };
        return {
          data: {
            success: true,
            status: 'qualified',
            diamonds_status: 'granted',
            diamonds: 500,
            chips_status: 'granted',
            chips: 25,
          },
          error: null,
        };
      },
    },
    outcome,
    inv,
    () => {},
    { retryDelaysMs: [1, 2] }
  );
  assert.equal(attempts, 2);
  assert.equal(retried.kind, 'signup');

  // Non-transient error still fails on attempt 1 without retry.
  let nonTransientAttempts = 0;
  await assert.rejects(
    applyVipPromoAward(
      {
        async rpc() {
          nonTransientAttempts++;
          return { data: null, error: { code: '42501', message: 'permission denied' } };
        },
      },
      outcome,
      inv,
      () => {},
      { retryDelaysMs: [1, 2] }
    ),
    /permission denied/
  );
  assert.equal(nonTransientAttempts, 1);

  // isVipInvoiceAlreadySettled requires charge_id + payment_intent_id + settled unreversed award.
  const mockDb = ({ term, signup }) => ({
    from(table) {
      return {
        select() { return this; },
        eq() { return this; },
        async maybeSingle() {
          if (table === 'vip_paid_invoice_terms') return { data: term, error: null };
          if (table === 'vip_signup_promo_awards') return { data: signup, error: null };
          return { data: null, error: null };
        },
      };
    },
  });
  assert.equal(
    await isVipInvoiceAlreadySettled(
      mockDb({
        term: { stripe_invoice_id: 'in_retry1', kind: 'signup', charge_id: 'ch_1', payment_intent_id: 'pi_1' },
        signup: { diamonds_status: 'granted', chips_status: 'granted', reversed_at: null },
      }),
      'in_retry1'
    ),
    true
  );
  assert.equal(
    await isVipInvoiceAlreadySettled(
      mockDb({
        term: { stripe_invoice_id: 'in_retry1', kind: 'signup', charge_id: null, payment_intent_id: 'pi_1' },
        signup: { diamonds_status: 'granted', chips_status: 'granted', reversed_at: null },
      }),
      'in_retry1'
    ),
    false
  );
  assert.equal(
    await isVipInvoiceAlreadySettled(
      mockDb({
        term: { stripe_invoice_id: 'in_retry1', kind: 'signup', charge_id: 'ch_1', payment_intent_id: 'pi_1' },
        signup: { diamonds_status: 'granted', chips_status: 'error', reversed_at: null },
      }),
      'in_retry1'
    ),
    false
  );

  // resolvePaidVipWebhookAlerts deduplicates open IDs across invoice_id and event_id and posts :resolved twin.
  const recorded = [];
  const ids = await resolvePaidVipWebhookAlerts({
    invoiceId: 'in_1Up74HQMAlYoh8I4E1CvUi3c',
    eventId: 'evt_1Up74LQMAlYoh8I4XaS3nx95',
    nowMs: Date.parse('2026-12-21T14:00:00Z'),
    async findOpen({ field }) {
      return field === 'invoice_id' ? [461931] : [461931, 461932];
    },
    async record(events) {
      recorded.push(...events);
      return [462000];
    },
  });
  assert.deepEqual(ids, [462000]);
  assert.equal(recorded.length, 1);
  assert.equal(recorded[0].source, VIP_WEBHOOK_ALERT_SOURCE);
  assert.equal(recorded[0].alertname, VIP_WEBHOOK_UNCONFIRMED_ALERT);
  assert.equal(recorded[0].status, 'resolved');
  assert.equal(
    recorded[0].event_key,
    'e5eb22005071147c453493a881c6b8294038ef93947daadb1153b61999c7e42e:resolved'
  );
  assert.deepEqual(recorded[0].payload.resolves_event_ids, [461931, 461932]);
});

test('class hardening law: VIP settlement/award functions enforce canonical profiles lock order and never swallow transient SQLSTATEs into critical alerts', () => {
  const recentFiles = readdirSync(MIGRATIONS_DIR)
    .filter((f) => /^\d{14}_.*\.sql$/.test(f) && f >= '20261201000000')
    .sort();
  assert.ok(recentFiles.length >= 10, `Expected recent migrations from 20261201 onward, found ${recentFiles.length}`);

  const latestBody = new Map();
  const fnRegex =
    /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+((?:public|smarter_private)\.[a-z0-9_]+)\s*\([^)]*\)[\s\S]*?AS\s+(\$[a-zA-Z0-9_]*\$)([\s\S]*?)\2/gi;

  for (const file of recentFiles) {
    const sql = readMigration(file).replace(/--[^\n]*/g, '');
    for (const m of sql.matchAll(fnRegex)) {
      latestBody.set(m[1].toLowerCase(), { file, body: m[3] });
    }
  }

  // Class Guard A: Every VIP settlement/award/claim/reversal RPC must lock public.profiles
  // FOR NO KEY UPDATE (or FOR UPDATE) before locking vip_subscriptions, award tables, or fn_club_membership_lock.
  const vipLockFunctions = [
    ['public.fn_sp_settle_vip_paid_invoice', ['public.vip_subscriptions', 'vip-paid-invoice:']],
    ['public.fn_sp_vip_signup_promo_award', ['public.vip_subscriptions', 'public.vip_signup_promo_awards', 'fn_club_membership_lock']],
    ['public.fn_sp_vip_renewal_promo_award', ['public.vip_subscriptions', 'public.vip_renewal_promo_awards', 'award_diamonds_v2']],
    ['public.fn_sp_vip_signup_promo_claim_chips', ['public.vip_signup_promo_awards', 'fn_club_membership_lock']],
    ['public.fn_sp_vip_promo_payment_reversed', ['vip-paid-invoice:', 'weekly-welcome-history:']],
  ];

  for (const [fnName, downstreamTargets] of vipLockFunctions) {
    const entry = latestBody.get(fnName);
    assert.ok(entry, `Expected ${fnName} in recent migrations`);
    const profileLockIdx = entry.body.search(/FROM\s+public\.profiles\b[\s\S]{0,120}?FOR\s+(?:NO\s+KEY\s+)?UPDATE/i);
    assert.ok(
      profileLockIdx > -1,
      `${fnName} (${entry.file}) must acquire public.profiles FOR NO KEY UPDATE / FOR UPDATE first`
    );
    for (const target of downstreamTargets) {
      const targetIdx = entry.body.indexOf(target, profileLockIdx + 1);
      const firstTargetIdx = entry.body.indexOf(target);
      if (fnName === 'public.fn_sp_vip_promo_payment_reversed' && !target.endsWith(':')) continue;
      assert.ok(
        firstTargetIdx === -1 || profileLockIdx < firstTargetIdx || targetIdx > profileLockIdx,
        `${fnName} (${entry.file}) touches ${target} before locking public.profiles`
      );
      if (target.endsWith(':')) {
        assert.ok(
          profileLockIdx < firstTargetIdx,
          `${fnName} (${entry.file}) acquires ${target} advisory lock before locking public.profiles`
        );
      }
    }
  }

  // Class Guard B: No SQL function that writes critical rows to public.financial_alerts
  // and uses EXCEPTION WHEN OTHERS may swallow 40P01/40001/55P03/57014 into an alert.
  for (const [fnName, { file, body }] of latestBody.entries()) {
    const writesCriticalAlert =
      /INSERT\s+INTO\s+public\.financial_alerts\b/i.test(body) && /'critical'/i.test(body);
    const catchesWhenOthers = /EXCEPTION\s+WHEN\s+OTHERS\s+THEN/i.test(body);
    if (!writesCriticalAlert || !catchesWhenOthers) continue;
    assert.ok(
      body.includes("'40P01'") && body.includes("'40001'") && body.includes("'55P03'") && body.includes("'57014'"),
      `${fnName} (${file}) writes critical financial_alerts and catches WHEN OTHERS without propagating/excluding transient SQLSTATEs (40P01, 40001, 55P03, 57014)`
    );
  }

  // Class Guard C: Stripe webhook handler must wrap VIP admission/projection/finalizer RPCs in
  // bounded transient concurrency retry (vipSubscriptionRpc) and suppress false
  // StripeVipPaymentUnconfirmed alerts when a sibling worker already settled the invoice.
  const stripeWebhookSrc = readFileSync(join(ROOT, 'pages/api/store/webhooks/stripe.js'), 'utf8');
  for (const rpcName of [
    'admit_vip_subscription_checkout',
    'apply_vip_subscription_projection',
    'finalize_vip_subscription_admission',
  ]) {
    assert.match(
      stripeWebhookSrc,
      new RegExp(`vipSubscriptionRpc\\(\\(\\)\\s*=>\\s*getSupabase\\(\\)\\.rpc\\(\\s*'${rpcName}'`),
      `stripe.js must wrap ${rpcName} in vipSubscriptionRpc transient retry`
    );
  }
  assert.match(
    stripeWebhookSrc,
    /isVipInvoiceAlreadySettled\(getSupabase\(\),\s*invoiceId\)/,
    'alertPaidVipFailure must verify isVipInvoiceAlreadySettled before firing StripeVipPaymentUnconfirmed'
  );
  assert.match(
    stripeWebhookSrc,
    /isVipInvoiceAlreadyCompensated\(stripe,\s*invoiceId\)/,
    'alertPaidVipFailure must verify isVipInvoiceAlreadyCompensated before firing StripeVipPaymentUnconfirmed'
  );
  assert.doesNotMatch(
    stripeWebhookSrc,
    /Verify the membership and both reward receipts before taking action/i,
    'Stripe webhook operational alerts must never ask the owner to manually verify VIP membership and reward receipts'
  );
});
