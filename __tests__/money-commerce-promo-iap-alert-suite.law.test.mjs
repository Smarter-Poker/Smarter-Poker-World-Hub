/**
 * MONEY, COMMERCE, PROMO, IAP & OPERATIONAL ALERT HARDENING SUITE (2026-12-21).
 *
 * Proves FAIL-BEFORE on exact production pre-image functions and PASS-AFTER on
 * isolated PostgreSQL 17 after applying:
 *   - 20261221190500_operational_alert_repeat_twins_and_hot_indexes.sql
 *   - 20261221191000_money_commerce_promo_iap_lock_and_subxact_hardening.sql
 * plus estate-wide PL/pgSQL subtransaction concurrency & alert-classification laws.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { makeScratchDir, postgresEnv } from './helpers/postgres-scratch.mjs';
import {
  PAID_CHECKOUT_UNCONFIRMED_ALERT,
  VIP_WEBHOOK_ALERT_SOURCE,
  VIP_WEBHOOK_UNCONFIRMED_ALERT,
  canCoalesceSettledVipWebhookBurst,
  extractPaidNonVipStripeCheckout,
  isDisputeFavorableClosure,
  isPaidStripeCheckoutAlreadySettled,
  isPlatformFreezeVipDeferral,
  reconcileWonVipPromoDispute,
  resolvePaidStripeCheckoutAlerts,
  resolvePaidVipWebhookAlerts,
} from '../src/lib/store/vipPromoAwards.mjs';
import { commanderEventSummary } from '../src/lib/commanderBilling.mjs';
import { reverseVipGift } from '../src/lib/store/vipGiftStripe.js';
import {
  attemptKingsClubAdOfferAutoPayout,
  runKingsClubAdOfferSweep,
} from '../src/lib/acquisition/kingsClubAdOfferPayout.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MIGRATIONS_DIR = join(ROOT, 'supabase', 'migrations');
const require = createRequire(import.meta.url);
const pg = require('pg');

function stripRollbackComment(sql) {
  return sql.split(/^-- (?:═+\n-- )?ROLLBACK\b/m)[0];
}

function findMigration(pattern) {
  const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
  assert.ok(files.length >= 200, `Expected World Hub migration corpus, got ${files.length}`);
  const match = files.find((name) => pattern.test(name));
  assert.ok(match, `Expected migration matching ${pattern}`);
  return match;
}

async function freePort() {
  const srv = net.createServer();
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const { port } = srv.address();
  await new Promise((resolve) => srv.close(resolve));
  return port;
}

const BASE_SCHEMA_SQL = `
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS smarter_private;

CREATE OR REPLACE FUNCTION extensions.digest(data text, type text)
RETURNS bytea LANGUAGE sql IMMUTABLE AS $$
  SELECT pg_catalog.sha256(pg_catalog.convert_to(data, 'UTF8'))
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END $$;

CREATE OR REPLACE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), 'service_role')
$$;

CREATE TABLE auth.users (
  id uuid PRIMARY KEY,
  email text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY,
  username text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  phone text,
  phone_verified boolean DEFAULT false,
  email_verified boolean DEFAULT false,
  referred_by uuid,
  is_horse boolean DEFAULT false,
  is_vip boolean DEFAULT false,
  vip_tier text,
  vip_expires_at timestamptz,
  vip_gift_id uuid,
  vip_lifetime_card_purchase_id uuid,
  diamonds integer DEFAULT 0,
  diamond_balance integer DEFAULT 0
);

CREATE TABLE smarter_private.sp_real_humans (
  id uuid PRIMARY KEY,
  username text,
  created_at timestamptz NOT NULL DEFAULT now(),
  phone_verified boolean DEFAULT true
);

CREATE TABLE public.clubs (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  owner_id uuid,
  requires_approval boolean DEFAULT false,
  lifecycle_status text DEFAULT 'active'
);

CREATE TABLE public.union_clubs (
  union_id uuid NOT NULL,
  club_id uuid NOT NULL,
  PRIMARY KEY (union_id, club_id)
);

CREATE TABLE public.union_wallets (
  union_id uuid PRIMARY KEY,
  promo_wallet numeric NOT NULL DEFAULT 100000,
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE public.union_wallet_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  union_id uuid,
  club_id uuid,
  wallet text,
  direction text,
  amount numeric,
  balance_after numeric,
  tx_type text,
  notes text,
  created_by uuid,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE public.club_members (
  club_id uuid NOT NULL,
  user_id uuid NOT NULL,
  role text DEFAULT 'player',
  status text DEFAULT 'active',
  is_active boolean DEFAULT true,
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

CREATE TABLE public.chip_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid,
  from_type text,
  from_entity_id uuid,
  to_type text,
  to_entity_id uuid,
  amount numeric NOT NULL,
  category text,
  status text DEFAULT 'posted',
  correlation_id uuid,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE public.chip_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid,
  from_user_id uuid,
  to_user_id uuid,
  amount numeric,
  transaction_type text,
  notes text,
  metadata jsonb DEFAULT '{}'::jsonb,
  balance_after numeric,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE public.tournament_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid,
  issued_by uuid,
  holder_id uuid,
  value numeric,
  note text,
  redemption_mode text,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE public.diamond_packages (
  package_key text PRIMARY KEY,
  display_name text,
  diamonds integer NOT NULL,
  bonus_diamonds integer NOT NULL DEFAULT 0,
  price_usd numeric NOT NULL,
  sort integer DEFAULT 1
);

CREATE TABLE public.diamond_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  package_name text,
  diamonds_amount integer NOT NULL DEFAULT 0,
  bonus_diamonds integer NOT NULL DEFAULT 0,
  price_usd numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending',
  stripe_checkout_session_id text,
  stripe_payment_intent_id text,
  completed_at timestamptz,
  refunded_amount_cents integer DEFAULT 0,
  refunded_diamonds integer DEFAULT 0,
  refunded_at timestamptz,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE public.diamond_purchase_lots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  purchase_id uuid UNIQUE,
  issued integer NOT NULL,
  consumed integer NOT NULL DEFAULT 0,
  refunded integer NOT NULL DEFAULT 0,
  frozen_at timestamptz,
  settled_at timestamptz DEFAULT now()
);

CREATE TABLE public.diamond_debts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  purchase_id uuid,
  amount integer NOT NULL,
  reason text,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE public.diamond_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  type text,
  transaction_type text,
  amount integer NOT NULL,
  balance_after integer,
  description text,
  reference_id text,
  source text,
  metadata jsonb DEFAULT '{}'::jsonb,
  counterparty text,
  issuance_class text,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE public.vip_subscriptions (
  user_id uuid PRIMARY KEY,
  stripe_subscription_id text,
  stripe_customer_id text,
  plan text,
  tier text,
  status text,
  price_usd numeric,
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean DEFAULT false,
  canceled_at timestamptz,
  cancel_reason text,
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE public.vip_subscription_checkout_claims (
  user_id uuid PRIMARY KEY,
  state text,
  session_id text,
  stripe_subscription_id text,
  expires_at timestamptz
);

CREATE TABLE public.vip_paid_invoice_terms (
  stripe_invoice_id text PRIMARY KEY,
  stripe_subscription_id text NOT NULL,
  user_id uuid NOT NULL,
  kind text NOT NULL,
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL,
  paid_at timestamptz NOT NULL,
  charge_id text,
  payment_intent_id text
);

CREATE TABLE public.vip_signup_promo_awards (
  user_id uuid PRIMARY KEY,
  stripe_subscription_id text NOT NULL,
  stripe_invoice_id text UNIQUE NOT NULL,
  amount_paid_cents integer NOT NULL,
  paid_at timestamptz NOT NULL,
  diamonds_status text NOT NULL DEFAULT 'pending',
  diamonds_detail jsonb DEFAULT '{}'::jsonb,
  chips_status text NOT NULL DEFAULT 'pending',
  chips_detail jsonb DEFAULT '{}'::jsonb,
  reversed_at timestamptz,
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE public.vip_renewal_promo_awards (
  stripe_invoice_id text PRIMARY KEY,
  user_id uuid NOT NULL,
  stripe_subscription_id text NOT NULL,
  amount_paid_cents integer NOT NULL,
  paid_at timestamptz NOT NULL,
  op_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  diamonds integer NOT NULL DEFAULT 0,
  chips numeric NOT NULL DEFAULT 20,
  stipend_reference_id text,
  club_id uuid,
  transaction_id uuid,
  awarded_at timestamptz,
  last_error text,
  reversed_at timestamptz,
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE public.vip_gifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid,
  recipient_id uuid,
  plan text NOT NULL,
  method text NOT NULL DEFAULT 'card',
  amount integer NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  session_id text,
  payment_intent_id text,
  delivered_at timestamptz,
  redeemed_at timestamptz,
  previous_entitlement jsonb,
  granted_entitlement jsonb
);

CREATE TABLE public.vip_lifetime_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  price_usd numeric NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  stripe_checkout_session_id text,
  stripe_payment_intent_id text,
  completed_at timestamptz,
  entitlement_acquired_at timestamptz,
  previous_is_vip boolean,
  previous_vip_tier text,
  previous_vip_expires_at timestamptz,
  refunded_amount_cents integer DEFAULT 0,
  dispute_id text,
  dispute_status text,
  reversal_reason text,
  reversed_at timestamptz,
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE public.merchandise_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  payment_method text NOT NULL DEFAULT 'card',
  status text NOT NULL DEFAULT 'pending',
  items jsonb DEFAULT '[]'::jsonb,
  stripe_checkout_session_id text,
  stripe_payment_intent_id text,
  shipping_address jsonb,
  metadata jsonb DEFAULT '{}'::jsonb,
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE public.iap_products (
  product_id text PRIMARY KEY,
  kind text NOT NULL,
  package_key text,
  vip_tier text,
  price_usd numeric NOT NULL
);

CREATE TABLE public.iap_events (
  event_id text PRIMARY KEY,
  provider text NOT NULL DEFAULT 'revenuecat',
  event_type text NOT NULL,
  app_user_id uuid,
  product_id text,
  transaction_id text,
  original_transaction_id text,
  store text,
  environment text,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  result jsonb,
  raw jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE public.stripe_webhook_events (
  event_id text PRIMARY KEY,
  event_type text NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now(),
  processing_status text NOT NULL DEFAULT 'processing',
  locked_at timestamptz,
  completed_at timestamptz
);

CREATE TABLE public.financial_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  severity text NOT NULL,
  source text NOT NULL,
  message text NOT NULL,
  context jsonb NOT NULL DEFAULT '{}'::jsonb,
  resolved boolean NOT NULL DEFAULT false,
  resolved_at timestamptz,
  resolution text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.ca_drift_incidents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  status text NOT NULL DEFAULT 'open',
  resolved_at timestamptz
);

CREATE TABLE public.operational_alert_events (
  id bigserial PRIMARY KEY,
  source text NOT NULL,
  event_key text NOT NULL,
  alertname text NOT NULL,
  status text NOT NULL,
  severity text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  investigation_status text NOT NULL DEFAULT 'new',
  investigation jsonb NOT NULL DEFAULT '{}'::jsonb,
  received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  last_received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  delivery_count integer NOT NULL DEFAULT 1,
  UNIQUE (source, event_key)
);

CREATE TABLE smarter_private.reliability_alert_classes (
  id serial PRIMARY KEY,
  priority integer NOT NULL,
  source_pattern text NOT NULL DEFAULT '%',
  alertname_pattern text NOT NULL DEFAULT '%',
  severity_pattern text NOT NULL DEFAULT '%',
  job_pattern text NOT NULL DEFAULT '%',
  incident_class text NOT NULL,
  default_severity text NOT NULL DEFAULT 'warning',
  escalate_immediately boolean NOT NULL DEFAULT false,
  is_incident boolean NOT NULL DEFAULT true,
  quiet_window_seconds integer DEFAULT 1800,
  note text
);

CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  actor_id uuid,
  type text,
  title text,
  message text,
  link text,
  action_url text,
  data jsonb
);

CREATE TABLE public.sp_signup_welcome_back_awards (
  user_id uuid PRIMARY KEY,
  signed_up_at timestamptz,
  status text NOT NULL,
  amount numeric NOT NULL DEFAULT 25,
  union_id uuid,
  club_id uuid,
  op_id uuid,
  transaction_id uuid,
  awarded_at timestamptz,
  email text,
  phone text,
  last_error text,
  failed_at timestamptz,
  notification_at timestamptz,
  updated_at timestamptz DEFAULT now()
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

CREATE TABLE public.ca_signup_bonus_reviews (user_id uuid PRIMARY KEY, decision text);
CREATE TABLE public.club_invite_attributions (user_id uuid, club_id uuid, status text, joined_at timestamptz);
CREATE TABLE smarter_private.club_invite_join_notifications (club_id uuid, member_user_id uuid, state text);
CREATE TABLE public.anti_cheat_device_sightings (
  user_id uuid, device_id text, ip text, user_agent text,
  first_seen timestamptz, last_seen timestamptz, hits integer,
  PRIMARY KEY (user_id, device_id, ip)
);
CREATE TABLE public.ca_signup_promo_verified_phones (user_id uuid PRIMARY KEY, phone_hash text);
CREATE TABLE public.ca_signup_promo_identity_claims (
  identity_kind text, identity_hash text, user_id uuid, operation_id uuid,
  PRIMARY KEY (identity_kind, identity_hash)
);
CREATE TABLE public.club_invite_promo_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid UNIQUE NOT NULL,
  club_id uuid NOT NULL,
  union_id uuid NOT NULL,
  invite_code text,
  offer_type text NOT NULL,
  amount numeric NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  op_id uuid NOT NULL DEFAULT gen_random_uuid(),
  ad_id text,
  form_id text,
  utm_campaign text,
  offer_source text,
  carrier_type text,
  claim_ip_sha256 text,
  email_sha256 text,
  phone_sha256 text,
  ticket_id uuid,
  transaction_id uuid,
  expires_at timestamptz,
  claimed_at timestamptz,
  hold_reason text,
  last_error text,
  email_code_hash text,
  email_code_expires_at timestamptz,
  updated_at timestamptz DEFAULT now()
);
CREATE TABLE public.club_invite_ticket_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  offer_type text,
  risk_level text DEFAULT 'low',
  ticket_status text,
  ticket_issued_at timestamptz,
  auto_payout_status text,
  auto_payout_ticket_id uuid,
  auto_payout_transaction_id uuid,
  auto_payout_expires_at timestamptz,
  phone_verified boolean,
  club_joined boolean,
  notes text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);
CREATE TABLE public.club_invite_chip_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  club_id uuid NOT NULL,
  union_id uuid NOT NULL,
  amount numeric NOT NULL DEFAULT 25,
  status text NOT NULL DEFAULT 'pending',
  op_id uuid NOT NULL DEFAULT gen_random_uuid(),
  note text,
  claimed_at timestamptz,
  transaction_id uuid,
  last_error text,
  updated_at timestamptz DEFAULT now()
);

-- Controlled test hooks so we can inject transient 55P03 / 40P01 / freeze conditions deterministically.
CREATE SEQUENCE public.test_fault_seq;
CREATE TABLE public.test_fault_injector (
  target text PRIMARY KEY,
  sqlstate text,
  fail_times integer NOT NULL DEFAULT 0
);

CREATE OR REPLACE FUNCTION public.fn_caller_is_engine() RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE OR REPLACE FUNCTION public.fn_platform_frozen() RETURNS boolean LANGUAGE sql AS $$
  SELECT COALESCE(current_setting('test.platform_frozen', true), '') = '1'
$$;
CREATE OR REPLACE FUNCTION public.fn_entry_purchases_frozen() RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE OR REPLACE FUNCTION public.fn_sp_setting(p_key text, p_default numeric) RETURNS numeric LANGUAGE sql AS $$ SELECT p_default $$;
CREATE OR REPLACE FUNCTION public.fn_club_membership_lock(p_user uuid) RETURNS void LANGUAGE sql AS $$
  SELECT pg_advisory_xact_lock(hashtextextended('club-member:' || COALESCE(p_user::text, ''), 0))
$$;
CREATE OR REPLACE FUNCTION public.fn_club_invite_emit_joined(uuid, uuid) RETURNS void LANGUAGE sql AS $$ SELECT $$;
CREATE OR REPLACE FUNCTION public.fn_club_membership_count(uuid, uuid) RETURNS integer LANGUAGE sql AS $$ SELECT 0 $$;
CREATE OR REPLACE FUNCTION public.fn_club_membership_cap() RETURNS integer LANGUAGE sql AS $$ SELECT 20 $$;
CREATE OR REPLACE FUNCTION public.fn_ca_commerce_admit(text, uuid, text, text, uuid) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('allowed', true)
$$;
CREATE OR REPLACE FUNCTION public.fn_club_recorded_upline(uuid, uuid) RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;
CREATE OR REPLACE FUNCTION smarter_private.remember_club_referral(uuid, uuid, uuid, uuid) RETURNS void LANGUAGE sql AS $$ SELECT $$;
CREATE OR REPLACE FUNCTION smarter_private.club_placement_referrer(uuid, uuid) RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;
CREATE OR REPLACE FUNCTION smarter_private.bankroll_challenge_has_chip_dumping(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE OR REPLACE FUNCTION smarter_private.bankroll_challenge_earned_credit(text, text) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE OR REPLACE FUNCTION smarter_private.vip_signup_promo_qualified(p_user uuid) RETURNS boolean LANGUAGE sql AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.vip_signup_promo_awards a
     WHERE a.user_id = p_user AND a.amount_paid_cents = 100 AND a.reversed_at IS NULL
  )
$$;
CREATE OR REPLACE FUNCTION public.fn_sp_player_has_played(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE OR REPLACE FUNCTION public.fn_sp_player_has_received_chips(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE OR REPLACE FUNCTION public.fn_ca_signup_bonus_existing_player(uuid) RETURNS text LANGUAGE sql AS $$ SELECT NULL::text $$;
CREATE OR REPLACE FUNCTION public.fn_ca_signup_promo_claim_identity(uuid, uuid) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('success', true)
$$;
CREATE OR REPLACE FUNCTION public.fn_raise_notification(uuid, text, text, text, text, jsonb) RETURNS void LANGUAGE sql AS $$ SELECT $$;
CREATE OR REPLACE FUNCTION public.fn_ca_diamond_rule_mode(text) RETURNS text LANGUAGE sql AS $$ SELECT 'observe'::text $$;

CREATE TABLE public.test_diamond_incidents (
  id serial PRIMARY KEY,
  code text,
  severity text,
  user_id uuid,
  amount bigint,
  source text,
  detail jsonb
);
CREATE OR REPLACE FUNCTION public.fn_ca_diamond_incident(
  p_code text, p_sev text, p_user uuid, p_amt bigint, p_src text, p_detail jsonb
) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public.test_diamond_incidents(code, severity, user_id, amount, source, detail)
  VALUES (p_code, p_sev, p_user, p_amt, p_src, p_detail);
END $$;

CREATE OR REPLACE FUNCTION public.fn_ca_authorize_funded_return(text, uuid, text, uuid, integer, text) RETURNS void LANGUAGE sql AS $$ SELECT $$;
CREATE OR REPLACE FUNCTION public.fn_refund_shop_purchase(uuid, uuid, uuid, text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('success', true)
$$;
CREATE OR REPLACE FUNCTION public.fn_purchase_club_shop_item_diamonds(uuid, uuid, uuid, text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('success', true)
$$;
CREATE OR REPLACE FUNCTION public.purchase_vip_with_diamonds_atomic_v2(uuid, integer, integer, text, text, text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('success', true)
$$;
CREATE OR REPLACE FUNCTION public.reserve_merch_order(jsonb) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('success', true)
$$;

CREATE OR REPLACE FUNCTION public.add_diamonds_to_balance(
  p_user_id uuid, p_amount integer, p_type text, p_desc text, p_ref text
) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  v_bal integer;
BEGIN
  UPDATE public.profiles
     SET diamonds = COALESCE(diamonds, 0) + p_amount,
         diamond_balance = COALESCE(diamond_balance, 0) + p_amount,
         updated_at = now()
   WHERE id = p_user_id
   RETURNING diamonds INTO v_bal;
  INSERT INTO public.diamond_transactions(user_id, type, transaction_type, amount, balance_after, description, reference_id)
  VALUES (p_user_id, p_type, p_type, p_amount, v_bal, p_desc, p_ref);
  RETURN jsonb_build_object('success', true, 'new_balance', v_bal);
END $$;

CREATE OR REPLACE FUNCTION public.fn_ca_mint(
  p_asset text, p_kind text, p_user uuid, p_amount integer, p_note text, p_ref text, p_class text
) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  v_bal integer;
BEGIN
  IF COALESCE(current_setting('test.diamond_frozen', true), '') = '1' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'diamond_issuance_frozen');
  END IF;
  UPDATE public.profiles
     SET diamonds = COALESCE(diamonds, 0) + p_amount,
         diamond_balance = COALESCE(diamond_balance, 0) + p_amount
   WHERE id = p_user
   RETURNING diamonds INTO v_bal;
  INSERT INTO public.diamond_transactions(user_id, type, transaction_type, amount, balance_after, description, reference_id, issuance_class)
  VALUES (p_user, 'mint', 'vip_signup', p_amount, v_bal, p_note, p_ref, p_class);
  RETURN jsonb_build_object('ok', true, 'balance_after', v_bal);
END $$;

CREATE OR REPLACE FUNCTION public.award_diamonds_v2(
  p_user uuid, p_type text, p_ref text, p_related text, p_meta jsonb
) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  v_bal integer;
BEGIN
  IF COALESCE(current_setting('test.diamond_frozen', true), '') = '1' THEN
    RETURN jsonb_build_object('success', false, 'reason', 'diamond_issuance_frozen');
  END IF;
  UPDATE public.profiles
     SET diamonds = COALESCE(diamonds, 0) + 500,
         diamond_balance = COALESCE(diamond_balance, 0) + 500
   WHERE id = p_user
   RETURNING diamonds INTO v_bal;
  INSERT INTO public.diamond_transactions(user_id, type, transaction_type, amount, balance_after, reference_id, metadata)
  VALUES (p_user, p_type, p_type, 500, v_bal, p_ref, COALESCE(p_meta, '{}'::jsonb));
  RETURN jsonb_build_object('success', true, 'balance_after', v_bal);
END $$;

CREATE OR REPLACE FUNCTION public.fn_promo_disburse(
  p_src_kind text, p_src_id uuid, p_dst_kind text, p_dst_id uuid,
  p_amount numeric, p_note text, p_club_id uuid, p_op_id uuid
) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  v_fault public.test_fault_injector%ROWTYPE;
  v_tx uuid := gen_random_uuid();
BEGIN
  SELECT * INTO v_fault FROM public.test_fault_injector WHERE target = 'fn_promo_disburse';
  IF FOUND AND nextval('public.test_fault_seq') <= v_fault.fail_times THEN
    RAISE EXCEPTION 'injected fault %', v_fault.sqlstate USING ERRCODE = v_fault.sqlstate;
  END IF;

  IF COALESCE(current_setting('test.disburse_refuse', true), '') = '1' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Insufficient Midway Union promo funds');
  END IF;

  INSERT INTO public.chip_ledger(club_id, from_type, from_entity_id, to_type, to_entity_id, amount, category, status, correlation_id)
  VALUES (p_club_id, 'union_wallet', p_src_id, 'player_wallet', p_dst_id, p_amount, 'promo', 'posted', p_op_id);
  RETURN jsonb_build_object('success', true, 'replayed', false, 'amount', p_amount, 'recipient_after', p_amount, 'transaction_id', v_tx::text);
END $$;

CREATE OR REPLACE FUNCTION public.trg_test_lot_fault() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_fault public.test_fault_injector%ROWTYPE;
BEGIN
  SELECT * INTO v_fault FROM public.test_fault_injector WHERE target = 'diamond_purchase_lots';
  IF FOUND AND nextval('public.test_fault_seq') <= v_fault.fail_times THEN
    RAISE EXCEPTION 'injected lot fault %', v_fault.sqlstate USING ERRCODE = v_fault.sqlstate;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_test_lot_fault
  BEFORE INSERT OR UPDATE ON public.diamond_purchase_lots
  FOR EACH ROW EXECUTE FUNCTION public.trg_test_lot_fault();
`;

test('PG17 fail-before / pass-after proof across operational alerts, promo RPCs, DR9 lots, VIP disputes, IAP, and expire_lapsed_vip', async () => {
  const bin = process.env.PG17_BINDIR
    || ['/opt/homebrew/opt/postgresql@17/bin', '/usr/lib/postgresql/17/bin'].find((p) => existsSync(join(p, 'initdb')));
  assert.ok(bin, 'PostgreSQL 17 binary directory is required');

  const dir = makeScratchDir('wh-money-suite-pg17-');
  const data = join(dir, 'db');
  const port = await freePort();
  const client = new pg.Client({ host: '127.0.0.1', port, user: 'postgres', database: 'postgres' });
  let started = false;

  try {
    execFileSync(join(bin, 'initdb'), ['-D', data, '-U', 'postgres', '--no-locale', '--encoding=UTF8', '--wal-segsize=1'], {
      stdio: 'ignore',
    });
    execFileSync(
      join(bin, 'pg_ctl'),
      ['-D', data, '-l', join(dir, 'pg.log'), '-o', `-F -p ${port} -k '' -c listen_addresses=127.0.0.1 -c timezone=UTC`, '-w', 'start'],
      { stdio: 'ignore', env: postgresEnv() }
    );
    started = true;
    await client.connect();

    // 1. Seed base schema + Phase 1 migrations (without their $pre$ check on predecessor bodies) + exact production pre-images.
    await client.query(BASE_SCHEMA_SQL);
    const mig150905 = stripRollbackComment(
      readFileSync(join(MIGRATIONS_DIR, findMigration(/^\d{14}_operational_alert_resolved_twin_closes_resolves_event_ids\.sql$/)), 'utf8')
    ).replace(/DO \$pre\$[\s\S]*?\$pre\$;/, '');
    const mig151226 = stripRollbackComment(
      readFileSync(join(MIGRATIONS_DIR, findMigration(/^\d{14}_vip_settlement_lock_order_and_alert_resolution\.sql$/)), 'utf8')
    ).replace(/DO \$pre\$[\s\S]*?\$pre\$;/, '');
    await client.query(mig150905);
    await client.query(mig151226);
    await client.query(readFileSync(join(ROOT, '__tests__', 'fixtures', 'money-commerce-suite-preimages.sql'), 'utf8'));
    await client.query(`
      CREATE TRIGGER vip_note_welcome_chips
        AFTER INSERT OR UPDATE ON public.sp_signup_welcome_back_awards
        FOR EACH ROW WHEN (NEW.status = 'awarded')
        EXECUTE FUNCTION smarter_private.vip_note_welcome_chips();
    `);

    // Seed shared reference rows
    const unionId = 'fade0000-0000-0000-0000-000000000001';
    const kingsId = 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
    const ownerId = '00000000-0000-0000-0000-000000000099';
    const u1 = '10000000-0000-0000-0000-000000000001';
    const u2 = '10000000-0000-0000-0000-000000000002';
    await client.query(`INSERT INTO public.clubs(id, name, owner_id) VALUES ($1, 'KINGS CLUB', $2)`, [kingsId, ownerId]);
    await client.query(`INSERT INTO public.union_clubs(union_id, club_id) VALUES ($1, $2)`, [unionId, kingsId]);
    await client.query(`INSERT INTO public.union_wallets(union_id, promo_wallet) VALUES ($1, 100000)`, [unionId]);
    await client.query(`INSERT INTO public.diamond_packages(package_key, display_name, diamonds, bonus_diamonds, price_usd) VALUES ('starter', 'starter', 100, 0, 10)`);
    await client.query(`INSERT INTO public.iap_products(product_id, kind, vip_tier, price_usd) VALUES ('com.sp.vip.monthly', 'vip', 'monthly', 20)`);
    for (const uid of [u1, u2]) {
      await client.query(`INSERT INTO auth.users(id, email) VALUES ($1, $2)`, [uid, `${uid}@example.com`]);
      await client.query(`INSERT INTO public.profiles(id, username, phone, phone_verified, email_verified) VALUES ($1, $2, '15551234567', true, true)`, [uid, `Alias_${uid.slice(-4)}`]);
      await client.query(`INSERT INTO smarter_private.sp_real_humans(id, username, phone_verified) VALUES ($1, $2, true)`, [uid, `Alias_${uid.slice(-4)}`]);
      await client.query(`INSERT INTO public.club_members(club_id, user_id, role, status, is_active, membership_lifecycle_status) VALUES ($1, $2, 'player', 'active', true, 'active')`, [kingsId, uid]);
    }

    // ═══════════════════════════════════════════════════════════════════════
    // FAIL-BEFORE PROOFS (on exact production pre-images)
    // ═══════════════════════════════════════════════════════════════════════

    // (A) Item 8 + Item 9 FAIL-BEFORE:
    //     1) alertmanager resolved twin leaves status = 'firing'
    //     2) repeat :resolved episode on existing twin key fails to close newer firing row
    const amFiringPre = (await client.query(`
      SELECT public.fn_record_operational_alert('alertmanager', 'am-f-1', 'TestAlert', 'firing', 'warning',
        '{"alert":{"fingerprint":"fp1","startsAt":"2026-12-21T00:00:00Z"}}'::jsonb) AS id
    `)).rows[0].id;
    await client.query(`
      SELECT public.fn_record_operational_alert('alertmanager', 'am-r-1', 'TestAlert', 'resolved', 'warning',
        '{"alert":{"fingerprint":"fp1","startsAt":"2026-12-21T00:00:00Z"}}'::jsonb)
    `);
    const amStatusBefore = (await client.query(`SELECT status FROM public.operational_alert_events WHERE id = $1`, [amFiringPre])).rows[0].status;
    assert.equal(amStatusBefore, 'firing', 'FAIL-BEFORE proved: alertmanager resolved twin left firing row status=firing');

    const ep1Fire = (await client.query(`
      SELECT public.fn_record_operational_alert('worldhub.cron-health', 'ep1', 'ScheduledJobFailing', 'firing', 'warning', '{}'::jsonb) AS id
    `)).rows[0].id;
    await client.query(`
      SELECT public.fn_record_operational_alert('worldhub.cron-health', 'job:resolved', 'ScheduledJobFailing', 'resolved', 'info',
        jsonb_build_object('resolves_event_ids', jsonb_build_array($1::bigint)))
    `, [ep1Fire]);
    const ep2Fire = (await client.query(`
      SELECT public.fn_record_operational_alert('worldhub.cron-health', 'ep2', 'ScheduledJobFailing', 'firing', 'warning', '{}'::jsonb) AS id
    `)).rows[0].id;
    await client.query(`
      SELECT public.fn_record_operational_alert('worldhub.cron-health', 'job:resolved', 'ScheduledJobFailing', 'resolved', 'info',
        jsonb_build_object('resolves_event_ids', jsonb_build_array($1::bigint)))
    `, [ep2Fire]);
    const ep2StatusBefore = (await client.query(`SELECT status FROM public.operational_alert_events WHERE id = $1`, [ep2Fire])).rows[0].status;
    assert.equal(ep2StatusBefore, 'firing', 'FAIL-BEFORE proved: repeat :resolved twin ON CONFLICT left second episode stuck firing');

    // (B) Item 1 FAIL-BEFORE: fn_claim_kings_club_ad_offer swallows 40P01 into status='disburse_failed' instead of propagating
    await client.query(`SELECT setval('public.test_fault_seq', 1, false); INSERT INTO public.test_fault_injector(target, sqlstate, fail_times) VALUES ('fn_promo_disburse', '40P01', 1)`);
    const adPre = (await client.query(`SELECT public.fn_claim_kings_club_ad_offer($1, 'chips25') AS r`, [u1])).rows[0].r;
    assert.equal(adPre.status, 'disburse_failed', 'FAIL-BEFORE proved: fn_claim_kings_club_ad_offer swallowed 40P01 into disburse_failed');
    await client.query(`DELETE FROM public.test_fault_injector; DELETE FROM public.club_invite_promo_offers; DELETE FROM public.ca_signup_promo_identity_claims;`);

    // (C) Item 2 FAIL-BEFORE: settle_diamond_card_purchase_atomic swallows 40P01 on DR9 lot insert and commits without a lot row!
    await client.query('BEGIN');
    const dpPre = (await client.query(`
      INSERT INTO public.diamond_purchases(user_id, package_name, diamonds_amount, price_usd, status)
      VALUES ($1, 'starter', 100, 10, 'pending') RETURNING id
    `, [u1])).rows[0].id;
    await client.query(`SELECT setval('public.test_fault_seq', 1, false); INSERT INTO public.test_fault_injector(target, sqlstate, fail_times) VALUES ('diamond_purchase_lots', '40P01', 1)`);
    const settleDpPre = (await client.query(`SELECT public.settle_diamond_card_purchase_atomic($1, 'cs_live_pre', 'pi_pre') AS r`, [dpPre])).rows[0].r;
    assert.equal(settleDpPre.success, true, 'FAIL-BEFORE proved: settle_diamond_card_purchase_atomic swallowed 40P01 in DR9');
    const lotCountBefore = (await client.query(`SELECT count(*)::int AS n FROM public.diamond_purchase_lots WHERE purchase_id = $1`, [dpPre])).rows[0].n;
    assert.equal(lotCountBefore, 0, 'FAIL-BEFORE proved: purchase committed without a DR9 lot row on transient 40P01');
    await client.query('ROLLBACK');

    // (D) Item 16 FAIL-BEFORE: fn_iap_settle_event overwrites active Stripe sub_... row in vip_subscriptions
    await client.query('BEGIN');
    await client.query(`
      INSERT INTO public.vip_subscriptions(user_id, stripe_subscription_id, stripe_customer_id, plan, tier, status, price_usd, current_period_start, current_period_end)
      VALUES ($1, 'sub_ActiveStripeCard1', 'cus_1', 'monthly', 'monthly', 'active', 20, now(), now() + interval '20 days')
    `, [u1]);
    await client.query(`
      SELECT public.fn_iap_settle_event(jsonb_build_object(
        'id', 'iap_evt_pre_1', 'type', 'INITIAL_PURCHASE', 'app_user_id', $1::text,
        'product_id', 'com.sp.vip.monthly', 'transaction_id', 'txn_1', 'original_transaction_id', 'orig_1'
      ))
    `, [u1]);
    const subIdBefore = (await client.query(`SELECT stripe_subscription_id FROM public.vip_subscriptions WHERE user_id = $1`, [u1])).rows[0].stripe_subscription_id;
    assert.equal(subIdBefore, 'iap:orig_1', 'FAIL-BEFORE proved: fn_iap_settle_event clobbered active Stripe sub_... row');
    await client.query('ROLLBACK');

    // (E) Item 17 FAIL-BEFORE: expire_lapsed_vip() strips VIP even when vip_subscriptions has an active unexpired term
    await client.query('BEGIN');
    await client.query(`UPDATE public.profiles SET is_vip = true, vip_tier = 'monthly', vip_expires_at = now() - interval '5 minutes' WHERE id = $1`, [u1]);
    await client.query(`
      INSERT INTO public.vip_subscriptions(user_id, stripe_subscription_id, tier, status, current_period_start, current_period_end)
      VALUES ($1, 'sub_Unexpired1', 'monthly', 'active', now() - interval '1 hour', now() + interval '29 days')
    `, [u1]);
    const expiredBefore = (await client.query(`SELECT public.expire_lapsed_vip() AS n`)).rows[0].n;
    assert.equal(expiredBefore, 1, 'FAIL-BEFORE proved: expire_lapsed_vip stripped VIP despite active vip_subscriptions row');
    await client.query('ROLLBACK');

    // Seed stale financial_alerts mirror row before running Migration A so $reconcile$ proves bulk mirror closure too
    const faResolvedId = (await client.query(`
      INSERT INTO public.financial_alerts(severity, source, message, resolved, resolved_at)
      VALUES ('warning', 'test_fin_src', 'resolved historical', true, now()) RETURNING id
    `)).rows[0].id;
    const staleMirrorId = (await client.query(`
      INSERT INTO public.operational_alert_events(source, event_key, alertname, status, severity)
      VALUES ('financial-alerts-backfill', $1, 'test_fin_src', 'firing', 'warning') RETURNING id
    `, [`${faResolvedId}:firing`])).rows[0].id;

    // ═══════════════════════════════════════════════════════════════════════
    // APPLY MIGRATION A & MIGRATION B (verifies every $pre$ MD5 pin & $post$ guard!)
    // ═══════════════════════════════════════════════════════════════════════
    const migA = stripRollbackComment(
      readFileSync(join(MIGRATIONS_DIR, findMigration(/^\d{14}_operational_alert_repeat_twins_and_hot_indexes\.sql$/)), 'utf8')
    );
    const migB = stripRollbackComment(
      readFileSync(join(MIGRATIONS_DIR, findMigration(/^\d{14}_money_commerce_promo_iap_lock_and_subxact_hardening\.sql$/)), 'utf8')
    );
    const migD = stripRollbackComment(
      readFileSync(join(MIGRATIONS_DIR, findMigration(/^\d{14}_operational_alert_twin_recursion_and_indexed_prefix_guard\.sql$/)), 'utf8')
    );
    const migE = stripRollbackComment(
      readFileSync(join(MIGRATIONS_DIR, findMigration(/^\d{14}_operational_alert_twin_self_reentrancy_guard\.sql$/)), 'utf8')
    );
    await client.query(migA);
    await client.query(migB);
    await client.query(migD);
    await client.query(migE);
    const batchReconcile = (await client.query(`SELECT smarter_private.reconcile_stale_operational_alert_mirrors(100) AS r`)).rows[0].r;
    assert.equal(batchReconcile.total_resolved, 2, 'reconcile_stale_operational_alert_mirrors resolves both stale alertmanager & financial-alerts mirror rows');
    const batchReconcile2 = (await client.query(`SELECT smarter_private.reconcile_stale_operational_alert_mirrors(100) AS r`)).rows[0].r;
    assert.equal(batchReconcile2.total_resolved, 0, 'second reconcile_stale_operational_alert_mirrors pass is idempotent (0 remaining)');

    // ═══════════════════════════════════════════════════════════════════════
    // PASS-AFTER PROOFS
    // ═══════════════════════════════════════════════════════════════════════

    // (1) Migration A reconciled both the alertmanager stale firing row AND the financial-alerts mirror row
    assert.equal(
      (await client.query(`SELECT status FROM public.operational_alert_events WHERE id = $1`, [amFiringPre])).rows[0].status,
      'resolved',
      'PASS-AFTER: Migration A reconciled stale alertmanager firing row to resolved'
    );
    assert.equal(
      (await client.query(`SELECT status FROM public.operational_alert_events WHERE id = $1`, [staleMirrorId])).rows[0].status,
      'resolved',
      'PASS-AFTER: Migration A reconciled stale financial-alerts mirror row to resolved'
    );

    // (2) Item 8 + Item 9 PASS-AFTER: live alertmanager twin sets status='resolved' AND repeat :resolved twin closes episode 2 & 3!
    const amFire2 = (await client.query(`
      SELECT public.fn_record_operational_alert('alertmanager', 'am-f-2', 'TestAlert', 'firing', 'critical',
        '{"alert":{"fingerprint":"fp2","startsAt":"2026-12-21T01:00:00Z"}}'::jsonb) AS id
    `)).rows[0].id;
    await client.query(`
      SELECT public.fn_record_operational_alert('alertmanager', 'am-r-2', 'TestAlert', 'resolved', 'critical',
        '{"alert":{"fingerprint":"fp2","startsAt":"2026-12-21T01:00:00Z"}}'::jsonb)
    `);
    assert.equal(
      (await client.query(`SELECT status FROM public.operational_alert_events WHERE id = $1`, [amFire2])).rows[0].status,
      'resolved',
      'PASS-AFTER: alertmanager resolved twin sets status=resolved even for critical alerts'
    );

    // Repeat :resolved twin closes ep2Fire (which was left firing before Migration A!) and a new ep3Fire
    await client.query(`
      SELECT public.fn_record_operational_alert('worldhub.cron-health', 'job:resolved', 'ScheduledJobFailing', 'resolved', 'info',
        jsonb_build_object('resolves_event_ids', jsonb_build_array($1::bigint)))
    `, [ep2Fire]);
    assert.equal(
      (await client.query(`SELECT status FROM public.operational_alert_events WHERE id = $1`, [ep2Fire])).rows[0].status,
      'resolved',
      'PASS-AFTER: repeat :resolved twin update closed newer firing episode'
    );

    // Reopening a resolved single-key episode transitions status back to firing + investigation_status='new'
    await client.query(`SELECT public.fn_record_operational_alert('worldhub.text-channel', 'sms-key', 'TextsNotWorking', 'firing', 'critical', '{"n":1}'::jsonb)`);
    await client.query(`SELECT public.fn_record_operational_alert('worldhub.text-channel', 'sms-key', 'TextsNotWorking', 'resolved', 'info', '{"n":1}'::jsonb)`);
    assert.equal(
      (await client.query(`SELECT status FROM public.operational_alert_events WHERE source = 'worldhub.text-channel' AND event_key = 'sms-key'`)).rows[0].status,
      'resolved'
    );
    await client.query(`SELECT public.fn_record_operational_alert('worldhub.text-channel', 'sms-key', 'TextsNotWorking', 'firing', 'critical', '{"n":2}'::jsonb)`);
    const reopened = (await client.query(`SELECT status, investigation_status, payload FROM public.operational_alert_events WHERE source = 'worldhub.text-channel' AND event_key = 'sms-key'`)).rows[0];
    assert.equal(reopened.status, 'firing');
    assert.equal(reopened.investigation_status, 'new');
    assert.equal(reopened.payload.n, 2);

    // (3) Item 12 PASS-AFTER: complete_stripe_webhook_event prunes >35d done rows while keeping recent done & processing rows
    await client.query(`
      INSERT INTO public.stripe_webhook_events(event_id, event_type, processing_status, processed_at, completed_at)
      VALUES
        ('evt_old_done', 'invoice.paid', 'done', now() - interval '40 days', now() - interval '40 days'),
        ('evt_recent_done', 'invoice.paid', 'done', now() - interval '5 days', now() - interval '5 days'),
        ('evt_old_processing', 'invoice.paid', 'processing', now() - interval '40 days', NULL),
        ('evt_now', 'invoice.paid', 'processing', now(), NULL)
    `);
    await client.query(`SELECT public.complete_stripe_webhook_event('evt_now')`);
    const keptEvents = (await client.query(`SELECT event_id, processing_status FROM public.stripe_webhook_events ORDER BY event_id`)).rows;
    assert.deepEqual(
      keptEvents.map((r) => r.event_id),
      ['evt_now', 'evt_old_processing', 'evt_recent_done'],
      'PASS-AFTER: 35-day done receipt pruned while recent done and processing rows remain untouched'
    );

    // (4) Item 1 PASS-AFTER: fn_claim_kings_club_ad_offer & fn_claim_club_invite_chip_offers retry 55P03 and propagate 40P01
    await client.query(`SELECT setval('public.test_fault_seq', 1, false); INSERT INTO public.test_fault_injector(target, sqlstate, fail_times) VALUES ('fn_promo_disburse', '40P01', 1)`);
    await assert.rejects(
      client.query(`SELECT public.fn_claim_kings_club_ad_offer($1, 'chips25')`, [u1]),
      (err) => err.code === '40P01',
      'PASS-AFTER: fn_claim_kings_club_ad_offer propagates 40P01 instead of committing disburse_failed'
    );
    await client.query(`SELECT setval('public.test_fault_seq', 1, false); UPDATE public.test_fault_injector SET sqlstate = '55P03', fail_times = 2 WHERE target = 'fn_promo_disburse'`);
    const adOk = (await client.query(`SELECT public.fn_claim_kings_club_ad_offer($1, 'chips25') AS r`, [u1])).rows[0].r;
    assert.equal(adOk.success, true, 'PASS-AFTER: fn_claim_kings_club_ad_offer retried transient 55P03 and succeeded');
    assert.equal(adOk.status, 'auto_issued');

    await client.query(`INSERT INTO public.club_invite_chip_offers(user_id, club_id, union_id, amount, status) VALUES ($1, $2, $3, 25, 'pending')`, [u2, kingsId, unionId]);
    await client.query(`SELECT setval('public.test_fault_seq', 1, false); UPDATE public.test_fault_injector SET sqlstate = '40P01', fail_times = 1 WHERE target = 'fn_promo_disburse'`);
    await assert.rejects(
      client.query(`SELECT public.fn_claim_club_invite_chip_offers($1)`, [u2]),
      (err) => err.code === '40P01',
      'PASS-AFTER: fn_claim_club_invite_chip_offers propagates 40P01'
    );
    await client.query(`SELECT setval('public.test_fault_seq', 1, false); UPDATE public.test_fault_injector SET sqlstate = '55P03', fail_times = 2 WHERE target = 'fn_promo_disburse'`);
    const invOk = (await client.query(`SELECT public.fn_claim_club_invite_chip_offers($1) AS r`, [u2])).rows[0].r;
    assert.equal(invOk.claimed_count, 1, 'PASS-AFTER: fn_claim_club_invite_chip_offers retried 55P03 and claimed');
    await client.query(`DELETE FROM public.test_fault_injector`);

    // (5) Item 2 + Item 15 PASS-AFTER: settle_diamond_card_purchase_atomic & fn_diamond_purchase_refund propagate 40P01 on DR9 and resolve StripePaidCheckoutUnconfirmed
    const dpId = (await client.query(`
      INSERT INTO public.diamond_purchases(user_id, package_name, diamonds_amount, price_usd, status)
      VALUES ($1, 'starter', 100, 10, 'pending') RETURNING id
    `, [u1])).rows[0].id;
    const dpAlertKey = (await client.query(`
      SELECT encode(sha256(convert_to('{"alertname":"StripePaidCheckoutUnconfirmed","checkout":"diamond:' || $1::text || '","source":"worldhub.stripe-webhook"}', 'UTF8')), 'hex') AS k
    `, [dpId])).rows[0].k;
    const dpAlertRow = (await client.query(`
      SELECT public.fn_record_operational_alert('worldhub.stripe-webhook', $1, 'StripePaidCheckoutUnconfirmed', 'firing', 'critical', '{}'::jsonb) AS id
    `, [dpAlertKey])).rows[0].id;

    await client.query(`SELECT setval('public.test_fault_seq', 1, false); INSERT INTO public.test_fault_injector(target, sqlstate, fail_times) VALUES ('diamond_purchase_lots', '40P01', 1)`);
    await assert.rejects(
      client.query(`SELECT public.settle_diamond_card_purchase_atomic($1, 'cs_live_post', 'pi_post')`, [dpId]),
      (err) => err.code === '40P01',
      'PASS-AFTER: settle_diamond_card_purchase_atomic propagates 40P01 from DR9 lot write'
    );
    await client.query(`DELETE FROM public.test_fault_injector`);
    const dpSettled = (await client.query(`SELECT public.settle_diamond_card_purchase_atomic($1, 'cs_live_post', 'pi_post') AS r`, [dpId])).rows[0].r;
    assert.equal(dpSettled.success, true);
    assert.equal(
      (await client.query(`SELECT count(*)::int AS n FROM public.diamond_purchase_lots WHERE purchase_id = $1`, [dpId])).rows[0].n,
      1,
      'PASS-AFTER: DR9 lot row created atomically'
    );
    assert.equal(
      (await client.query(`SELECT status FROM public.operational_alert_events WHERE id = $1`, [dpAlertRow])).rows[0].status,
      'resolved',
      'PASS-AFTER: settling diamond purchase auto-resolved StripePaidCheckoutUnconfirmed'
    );

    await client.query(`SELECT setval('public.test_fault_seq', 1, false); INSERT INTO public.test_fault_injector(target, sqlstate, fail_times) VALUES ('diamond_purchase_lots', '40P01', 1)`);
    await assert.rejects(
      client.query(`SELECT public.fn_diamond_purchase_refund($1, 1000, 1000)`, [dpId]),
      (err) => err.code === '40P01',
      'PASS-AFTER: fn_diamond_purchase_refund propagates 40P01 from DR9 lot update'
    );
    await client.query(`DELETE FROM public.test_fault_injector`);

    // (6) Item 7 PASS-AFTER: vip_note_welcome_chips ignores paid_at > awarded_at clock skew & resolves StripeVipPaymentUnconfirmed
    const u3 = '10000000-0000-0000-0000-000000000003';
    await client.query(`INSERT INTO auth.users(id, email) VALUES ($1, 'u3@example.com')`, [u3]);
    await client.query(`INSERT INTO public.profiles(id, username, phone, phone_verified, email_verified) VALUES ($1, 'Alias_0003', '15559876543', true, true)`, [u3]);
    await client.query(`INSERT INTO smarter_private.sp_real_humans(id, username, phone_verified) VALUES ($1, 'Alias_0003', true)`, [u3]);
    await client.query(`INSERT INTO public.club_members(club_id, user_id, role, status, is_active, membership_lifecycle_status) VALUES ($1, $2, 'player', 'active', true, 'active')`, [kingsId, u3]);
    // Stripe paid_at 10 seconds AHEAD of DB clock!
    await client.query(`
      INSERT INTO public.vip_signup_promo_awards(user_id, stripe_subscription_id, stripe_invoice_id, amount_paid_cents, paid_at, diamonds_status, chips_status)
      VALUES ($1, 'sub_Skew1', 'in_Skew1', 100, clock_timestamp() + interval '10 seconds', 'granted', 'phone_not_verified')
    `, [u3]);
    const vipInvAlertKey = (await client.query(`
      SELECT encode(sha256(convert_to('{"alertname":"StripeVipPaymentUnconfirmed","payment":"in_Skew1","source":"worldhub.stripe-webhook"}', 'UTF8')), 'hex') AS k
    `)).rows[0].k;
    const vipInvAlertId = (await client.query(`
      SELECT public.fn_record_operational_alert('worldhub.stripe-webhook', $1, 'StripeVipPaymentUnconfirmed', 'firing', 'critical', '{}'::jsonb) AS id
    `, [vipInvAlertKey])).rows[0].id;
    const lateBonus = (await client.query(`SELECT public.fn_ca_signup_bonus($1) AS r`, [u3])).rows[0].r;
    assert.equal(lateBonus.success, true);
    assert.equal(
      (await client.query(`SELECT chips_status FROM public.vip_signup_promo_awards WHERE user_id = $1`, [u3])).rows[0].chips_status,
      'granted',
      'PASS-AFTER: late fn_ca_signup_bonus synced chips_status=granted despite paid_at > awarded_at clock skew'
    );
    assert.equal(
      (await client.query(`SELECT status FROM public.operational_alert_events WHERE id = $1`, [vipInvAlertId])).rows[0].status,
      'resolved',
      'PASS-AFTER: late phone verification chip grant auto-resolved StripeVipPaymentUnconfirmed'
    );

    // (7) Item 10 PASS-AFTER: fn_sp_vip_promo_payment_reversed dispute won vs lost symmetry
    await client.query(`SELECT public.fn_sp_vip_promo_payment_reversed('in_Skew1', 'sub_Skew1', 'charge.dispute.created', 'ch_Skew1')`);
    assert.notEqual(
      (await client.query(`SELECT reversed_at FROM public.vip_signup_promo_awards WHERE stripe_invoice_id = 'in_Skew1'`)).rows[0].reversed_at,
      null
    );
    assert.equal(
      (await client.query(`SELECT count(*)::int AS n FROM public.financial_alerts WHERE source = 'vip_promo_reversal' AND NOT resolved AND context ->> 'stripe_invoice_id' = 'in_Skew1'`)).rows[0].n,
      1
    );
    await client.query(`SELECT public.fn_sp_vip_promo_payment_reversed('in_Skew1', 'sub_Skew1', 'charge.dispute.closed:won', 'ch_Skew1')`);
    assert.equal(
      (await client.query(`SELECT reversed_at FROM public.vip_signup_promo_awards WHERE stripe_invoice_id = 'in_Skew1'`)).rows[0].reversed_at,
      null,
      'PASS-AFTER: won dispute without funds withdrawal cleared reversed_at'
    );
    assert.equal(
      (await client.query(`SELECT count(*)::int AS n FROM public.financial_alerts WHERE source = 'vip_promo_reversal' AND NOT resolved AND context ->> 'stripe_invoice_id' = 'in_Skew1'`)).rows[0].n,
      0,
      'PASS-AFTER: won dispute auto-resolved open vip_promo_reversal financial alert'
    );

    // (8) Item 14 SQL support: diamond_issuance_frozen returns status='frozen' without false critical alert
    const u4 = '10000000-0000-0000-0000-000000000004';
    await client.query(`INSERT INTO auth.users(id, email) VALUES ($1, 'u4@example.com')`, [u4]);
    await client.query(`INSERT INTO public.profiles(id, username, phone, phone_verified) VALUES ($1, 'Alias_0004', '15551112222', true)`, [u4]);
    await client.query(`
      INSERT INTO public.vip_subscriptions(user_id, stripe_subscription_id, stripe_customer_id, tier, status, price_usd, current_period_start, current_period_end)
      VALUES ($1, 'sub_Frz1', 'cus_Frz1', 'monthly', 'active', 1, now() - interval '1 minute', now() + interval '30 days')
    `, [u4]);
    await client.query('BEGIN');
    await client.query(`SET LOCAL test.diamond_frozen = '1'`);
    const frzRes = (await client.query(`
      SELECT public.fn_sp_vip_signup_promo_award($1, 'sub_Frz1', 'in_Frz1', 100, now()) AS r
    `, [u4])).rows[0].r;
    assert.equal(frzRes.status, 'frozen', 'PASS-AFTER: diamond_issuance_frozen yields status=frozen');
    assert.equal(
      (await client.query(`SELECT count(*)::int AS n FROM public.financial_alerts WHERE source = 'vip_signup_promo_diamonds' AND context ->> 'stripe_invoice_id' = 'in_Frz1'`)).rows[0].n,
      0,
      'PASS-AFTER: platform/diamond freeze never files a false critical vip_signup_promo_diamonds alert'
    );
    await client.query('ROLLBACK');

    // (9) Item 16 PASS-AFTER: fn_iap_settle_event preserves active Stripe card sub_... row & uses locked_at lease
    await client.query(`
      INSERT INTO public.vip_subscriptions(user_id, stripe_subscription_id, stripe_customer_id, plan, tier, status, price_usd, current_period_start, current_period_end)
      VALUES ($1, 'sub_ActiveStripeCard1', 'cus_1', 'monthly', 'monthly', 'active', 20, now(), now() + interval '20 days')
    `, [u1]);
    const iapPost = (await client.query(`
      SELECT public.fn_iap_settle_event(jsonb_build_object(
        'id', 'iap_evt_post_1', 'type', 'INITIAL_PURCHASE', 'app_user_id', $1::text,
        'product_id', 'com.sp.vip.monthly', 'transaction_id', 'txn_post_1', 'original_transaction_id', 'orig_post_1'
      )) AS r
    `, [u1])).rows[0].r;
    assert.equal(iapPost.success, true);
    assert.equal(iapPost.stripe_subscription_preserved, true);
    assert.equal(
      (await client.query(`SELECT stripe_subscription_id FROM public.vip_subscriptions WHERE user_id = $1`, [u1])).rows[0].stripe_subscription_id,
      'sub_ActiveStripeCard1',
      'PASS-AFTER: fn_iap_settle_event preserved active Stripe card subscription in vip_subscriptions'
    );

    // (10) Item 17 PASS-AFTER: expire_lapsed_vip() skips users with active unexpired vip_subscriptions and expires truly lapsed users
    await client.query(`UPDATE public.profiles SET is_vip = true, vip_tier = 'monthly', vip_expires_at = now() - interval '10 minutes' WHERE id IN ($1, $2)`, [u1, u2]);
    const expiredAfter = (await client.query(`SELECT public.expire_lapsed_vip() AS n`)).rows[0].n;
    assert.equal(expiredAfter, 1, 'PASS-AFTER: expire_lapsed_vip expired only u2 (no active sub) and protected u1 (active sub)');
    assert.equal((await client.query(`SELECT is_vip FROM public.profiles WHERE id = $1`, [u1])).rows[0].is_vip, true);
    assert.equal((await client.query(`SELECT is_vip FROM public.profiles WHERE id = $1`, [u2])).rows[0].is_vip, false);
  } finally {
    await client.end().catch(() => {});
    if (started) {
      execFileSync(join(bin, 'pg_ctl'), ['-D', data, '-m', 'immediate', '-w', 'stop'], { stdio: 'ignore' });
    }
    rmSync(dir, { recursive: true, force: true });
  }
});

test('estate-wide PL/pgSQL subtransaction concurrency & lock-order law across hardened money/commerce/promo functions', () => {
  const migrationFiles = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
  assert.ok(migrationFiles.length >= 200, `Expected World Hub migration corpus, got ${migrationFiles.length}`);

  const migBName = findMigration(/^\d{14}_money_commerce_promo_iap_lock_and_subxact_hardening\.sql$/);
  const migB = stripRollbackComment(readFileSync(join(MIGRATIONS_DIR, migBName), 'utf8'));

  const subxactProtectedFunctions = [
    'fn_ca_signup_bonus',
    'fn_sp_grant_promo_signup_chips',
    'fn_sp_vip_signup_promo_award',
    'fn_sp_vip_renewal_promo_award',
    'fn_claim_kings_club_ad_offer',
    'fn_claim_club_invite_chip_offers',
    'settle_diamond_card_purchase_atomic',
    'fn_diamond_purchase_refund',
    'fn_iap_settle_event',
  ];
  assert.ok(subxactProtectedFunctions.length === 9, 'Expected 9 subtransaction-protected money/promo functions');

  for (const fnName of subxactProtectedFunctions) {
    const start = migB.indexOf(`FUNCTION public.${fnName}(`);
    assert.ok(start !== -1, `Expected ${fnName} in 20261221191000`);
    const end = migB.indexOf('$function$;', start);
    const body = migB.slice(start, end);

    const catchBlocks = body.split(/\bEXCEPTION\b/i).slice(1);
    assert.ok(catchBlocks.length >= 1, `Expected EXCEPTION blocks in ${fnName}`);
    for (const rawBlock of catchBlocks) {
      const handler = rawBlock.split(/\bEND\s*;/i)[0];
      if (!/\bWHEN\s+OTHERS\s+THEN\b/i.test(handler)) continue;
      // A cleanup block that unconditionally ends with RAISE; is already safe.
      const whenOthersBody = handler.split(/\bWHEN\s+OTHERS\s+THEN\b/i)[1];
      if (/^\s*(?:PERFORM\s+(?:pg_catalog\.)?set_config\([^;]+;\s*)*RAISE\s*;\s*$/i.test(whenOthersBody)) continue;
      assert.match(
        whenOthersBody,
        /40P01[\s\S]*40001[\s\S]*55P03[\s\S]*57014[\s\S]*RAISE\s*;/,
        `${fnName} has an EXCEPTION WHEN OTHERS block that fails to re-raise transient concurrency SQLSTATEs (40P01/40001/55P03/57014)`
      );
    }
  }

  // Canonical profiles-first lock ordering checks
  for (const [fnName, childTable] of [
    ['redeem_vip_gift_atomic', 'FROM public.vip_gifts WHERE id = p_gift FOR UPDATE'],
    ['settle_vip_lifetime_card_purchase_atomic', 'FROM public.vip_lifetime_purchases\n   WHERE id = p_purchase_id\n   FOR UPDATE'],
    ['reconcile_vip_lifetime_card_reversal_atomic', 'FROM public.vip_lifetime_purchases\n   WHERE id = p_purchase_id\n   FOR UPDATE'],
    ['settle_diamond_card_purchase_atomic', 'FROM public.diamond_purchases WHERE id = p_purchase_id FOR UPDATE'],
    ['fn_diamond_purchase_refund', 'FROM public.diamond_purchases WHERE id = p_purchase_id FOR UPDATE'],
    ['fn_claim_kings_club_ad_offer', 'FROM public.club_invite_promo_offers'],
    ['fn_claim_club_invite_chip_offers', 'FROM public.club_invite_chip_offers o\n     WHERE o.id = v_cand.id'],
  ]) {
    const start = migB.indexOf(`FUNCTION public.${fnName}(`);
    const body = migB.slice(start, migB.indexOf('$function$;', start));
    const profLockIdx = body.search(/FROM\s+public\.profiles\b[\s\S]{0,120}\bFOR\s+(?:NO\s+KEY\s+)?UPDATE\b/);
    const childLockIdx = body.indexOf(childTable);
    assert.ok(profLockIdx > 0 && childLockIdx > profLockIdx, `${fnName} must lock public.profiles before ${childTable}`);
  }

  // Phase 3 unified SQL hardening checks (20261222143556 + 20261222144131)
  const migPhase3Alerts = stripRollbackComment(
    readFileSync(
      join(MIGRATIONS_DIR, findMigration(/^\d{14}_classify_and_resolve_all_remaining_operational_alert_sources\.sql$/)),
      'utf8'
    )
  );
  for (const requiredSource of [
    'worldhub.revenuecat-webhook',
    'kings-club-ad-offers',
    'meta-oauth-canary',
    'charity-scraper',
    'tour-scraper',
    'local.tour-scraper-runtime',
    'club-arena.heads-up-rematch-certification',
    'promo-leak-watch',
    'HostVolumeNotMounted',
    'HostEnvCredentialRejected',
    'sp-daily-digest',
    'owner-operational-push',
    'owner-operational-notifications',
  ]) {
    assert.ok(
      migPhase3Alerts.includes(`'${requiredSource}'`),
      `Phase 3 alert classification migration must classify ${requiredSource}`
    );
  }

  const migPhase3Money = stripRollbackComment(
    readFileSync(
      join(MIGRATIONS_DIR, findMigration(/^\d{14}_unify_signup_bonus_iap_dispute_gift_and_subxact_hardening\.sql$/)),
      'utf8'
    )
  );
  for (const [fnName, childTable] of [
    ['fn_ca_signup_bonus', 'PERFORM public.fn_club_membership_lock(p_user_id)'],
    ['fn_sp_vip_signup_promo_claim_chips', 'FROM public.vip_signup_promo_awards a WHERE a.user_id = p_user_id FOR UPDATE'],
    ['fn_ca_bankroll_challenge_pay_bonus', 'FROM public.ca_bankroll_challenge_entries'],
    ['fn_iap_settle_event', 'INSERT INTO public.vip_subscriptions'],
    ['fn_diamond_purchase_dispute', 'FROM public.diamond_purchases WHERE id = p_purchase_id FOR UPDATE'],
    ['reverse_vip_gift_atomic', 'FROM public.vip_gifts WHERE id = p_gift FOR UPDATE'],
    ['return_vip_gift_atomic', 'FROM public.vip_gifts WHERE id = p_gift FOR UPDATE'],
    ['fn_growth_apply_play_grant', 'FROM public.growth_play_chip_grants'],
  ]) {
    const start = migPhase3Money.indexOf(`FUNCTION public.${fnName}(`);
    assert.ok(start !== -1, `Expected ${fnName} in Phase 3 money hardening migration`);
    const body = migPhase3Money.slice(start, migPhase3Money.indexOf('$function$;', start));
    const profLockIdx = body.search(/FROM\s+public\.profiles\b[\s\S]{0,140}\bFOR\s+(?:NO\s+KEY\s+)?UPDATE\b/);
    const childLockIdx = body.indexOf(childTable);
    assert.ok(profLockIdx > 0 && childLockIdx > profLockIdx, `${fnName} must lock public.profiles before ${childTable}`);
  }
  for (const fnName of [
    'fn_ca_consume_purchase_lots',
    'fn_ca_diamond_incident',
    'fn_award_daily_mission_milestones',
    'fn_ca_commerce_execute_approved_refunds',
    'fn_sp_announcement_award_run',
    'fn_ca_kingfish_signup_bonus_on_event',
    'fn_ca_signup_bonus_on_member',
    'fn_bankroll_challenge_my_status',
    'fn_ca_bankroll_challenge_on_diamonds',
    'fn_ca_bankroll_challenge_on_ledger',
  ]) {
    const start = migPhase3Money.indexOf(`FUNCTION public.${fnName}(`);
    assert.ok(start !== -1, `Expected ${fnName} in Phase 3 money hardening migration`);
    const body = migPhase3Money.slice(start, migPhase3Money.indexOf('$function$;', start));
    assert.match(body, /40P01[\s\S]*40001[\s\S]*55P03[\s\S]*57014[\s\S]*RAISE\s*;/);
  }

  // Forward corpus guard (Item 13): any post-20261221190000 migration defining a money/promo/commerce/ledger
  // function with EXCEPTION WHEN OTHERS must re-raise transient concurrency SQLSTATEs (40P01, 40001, 55P03, 57014).
  const postCutoffFiles = migrationFiles.filter((f) => /^\d{14}_/.test(f) && f >= '20261221190000');
  assert.ok(postCutoffFiles.length >= 2, 'Expected post-20261221190000 money/alert suite migrations');
  const moneyLedgerRegex =
    /\b(?:chip_ledger|diamond_transactions|diamond_purchases|diamond_purchase_lots|vip_subscriptions|vip_signup_promo_awards|vip_renewal_promo_awards|fn_promo_disburse|fn_ca_mint|award_diamonds_v2|add_diamonds_to_balance|financial_alerts)\b/i;
  const fnRe =
    /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+((?:public|smarter_private)\.[a-z0-9_]+)\s*\([^)]*\)[\s\S]*?AS\s+(\$[a-zA-Z0-9_]*\$)([\s\S]*?)\2/gi;
  // An installed file can never be edited, so the body in force is judged: the
  // last file that defines each signature. An older body is excused only by a
  // later one that passes this same check.
  const inForce = new Map();
  for (const file of postCutoffFiles) {
    const cleanSql = stripRollbackComment(readFileSync(join(MIGRATIONS_DIR, file), 'utf8')).replace(/--[^\n]*/g, '');
    for (const m of cleanSql.matchAll(fnRe)) {
      const signature = m[0].slice(m[0].search(/FUNCTION/i), m[0].indexOf(')') + 1).replace(/\s+/g, ' ').toLowerCase();
      inForce.set(signature, { file, definitions: [m] });
    }
  }
  assert.ok(inForce.size >= 2, 'Expected money functions to judge');
  for (const { file, definitions } of inForce.values()) {
    for (const m of definitions) {
      const fnFullName = m[1];
      const fnBody = m[3];
      if (!moneyLedgerRegex.test(fnBody) || !/\bEXCEPTION\b[\s\S]*?\bWHEN\s+OTHERS\s+THEN\b/i.test(fnBody)) continue;
      for (const rawBlock of fnBody.split(/\bEXCEPTION\b/i).slice(1)) {
        const handler = rawBlock.split(/\bEND\s*;/i)[0];
        if (!/\bWHEN\s+OTHERS\s+THEN\b/i.test(handler)) continue;
        const whenOthersBody = handler.split(/\bWHEN\s+OTHERS\s+THEN\b/i)[1];
        if (/^\s*(?:PERFORM\s+(?:pg_catalog\.)?set_config\([^;]+;\s*)*RAISE\s*;\s*$/i.test(whenOthersBody)) continue;
        assert.match(
          whenOthersBody,
          /40P01[\s\S]*40001[\s\S]*55P03[\s\S]*57014[\s\S]*RAISE\s*;/,
          `${file} (${fnFullName}) catches WHEN OTHERS in a money/commerce/promo function without propagating 40P01/40001/55P03/57014`
        );
      }
    }
  }
});

test('JS webhook burst coalescing, freeze hold-down, won-dispute symmetry, non-VIP paid alert twins, and confirm-checkout wiring', async () => {
  // 1. Item 3: canCoalesceSettledVipWebhookBurst coalesces settled active VIP bursts and refuses admitting/drifted ones
  const startSec = 1766000000;
  const endSec = 1768678400;
  let claimState = null;
  let settledFlag = true;
  const mockDb = {
    from(table) {
      return {
        select() { return this; },
        eq() { return this; },
        async maybeSingle() {
          if (table === 'vip_subscriptions') {
            return {
              data: {
                user_id: '10000000-0000-0000-0000-000000000001',
                stripe_subscription_id: 'sub_Burst1',
                stripe_customer_id: 'cus_Burst1',
                tier: 'monthly',
                status: 'active',
                current_period_start: new Date(startSec * 1000).toISOString(),
                current_period_end: new Date(endSec * 1000).toISOString(),
                cancel_at_period_end: false,
              },
              error: null,
            };
          }
          if (table === 'vip_subscription_checkout_claims') {
            return { data: claimState ? { state: claimState } : null, error: null };
          }
          if (table === 'vip_paid_invoice_terms') {
            return {
              data: settledFlag
                ? { stripe_invoice_id: 'in_Burst1', kind: 'signup', charge_id: 'ch_1', payment_intent_id: 'pi_1' }
                : null,
              error: null,
            };
          }
          if (table === 'vip_signup_promo_awards') {
            return {
              data: { diamonds_status: 'granted', chips_status: 'granted', reversed_at: null },
              error: null,
            };
          }
          return { data: null, error: null };
        },
      };
    },
  };

  const subEvent = {
    id: 'evt_BurstSub1',
    type: 'customer.subscription.updated',
    data: {
      object: {
        id: 'sub_Burst1',
        customer: 'cus_Burst1',
        latest_invoice: 'in_Burst1',
        livemode: false,
        status: 'active',
        cancel_at_period_end: false,
        current_period_start: startSec,
        current_period_end: endSec,
        metadata: { type: 'subscription', vip_tier: 'monthly' },
      },
    },
  };
  const coalescedSub = await canCoalesceSettledVipWebhookBurst(mockDb, subEvent);
  assert.equal(coalescedSub?.coalesced, true);
  assert.equal(coalescedSub?.invoiceId, 'in_Burst1');

  claimState = 'admitting';
  assert.equal(await canCoalesceSettledVipWebhookBurst(mockDb, subEvent), null, 'Never coalesce while admission fence is open');
  claimState = null;
  settledFlag = false;
  assert.equal(await canCoalesceSettledVipWebhookBurst(mockDb, subEvent), null, 'Never coalesce when paid invoice rewards are unsettled');

  // 2. Item 10: reconcileWonVipPromoDispute calls fn_sp_vip_promo_payment_reversed with charge.dispute.closed:won
  const rpcCalls = [];
  const disputeDb = {
    async rpc(name, args) {
      rpcCalls.push({ name, args });
      return { data: true, error: null };
    },
  };
  assert.equal(
    await reconcileWonVipPromoDispute(
      disputeDb,
      { reviewStatus: 'won', invoiceId: 'in_Win1', subscriptionId: 'sub_Win1', chargeId: 'ch_Win1' },
      'charge.dispute.created'
    ),
    false,
    'Never clear reversal on dispute.created'
  );
  assert.equal(
    await reconcileWonVipPromoDispute(
      disputeDb,
      { reviewStatus: 'won', invoiceId: 'in_Win1', subscriptionId: 'sub_Win1', chargeId: 'ch_Win1' },
      'charge.dispute.closed'
    ),
    true
  );
  assert.equal(rpcCalls.length, 1);
  assert.equal(rpcCalls[0].args.p_event, 'charge.dispute.closed:won');

  // 3. Item 14: isPlatformFreezeVipDeferral recognizes frozen deferral responses without masking explicit stipend_error failures
  assert.equal(isPlatformFreezeVipDeferral({ status: 'frozen' }), true);
  assert.equal(isPlatformFreezeVipDeferral({ diamonds_detail: { reason: 'diamond_issuance_frozen' } }), true);
  assert.equal(isPlatformFreezeVipDeferral({ status: 'stipend_error: VIP stipend not verified: diamond_issuance_frozen' }), false);
  assert.equal(isPlatformFreezeVipDeferral({ status: 'qualified', chips_status: 'granted' }), false);

  // 4. Item 15: non-VIP paid Stripe checkout extraction, settled suppression, and :resolved twin closure
  const diamondDesc = extractPaidNonVipStripeCheckout({
    type: 'checkout.session.completed',
    data: {
      object: {
        id: 'cs_live_Diam1',
        mode: 'payment',
        payment_status: 'paid',
        amount_total: 1000,
        metadata: { type: 'diamonds', purchase_id: '20000000-0000-0000-0000-000000000001' },
      },
    },
  });
  assert.equal(diamondDesc?.product, 'diamonds');
  assert.equal(diamondDesc?.primaryKey, 'diamond:20000000-0000-0000-0000-000000000001');

  const settledCheckDb = {
    from(table) {
      assert.equal(table, 'diamond_purchases');
      return {
        select() { return this; },
        eq() { return this; },
        async maybeSingle() { return { data: { status: 'completed' }, error: null }; },
      };
    },
  };
  assert.equal(await isPaidStripeCheckoutAlreadySettled(settledCheckDb, diamondDesc), true);

  const recordedTwins = [];
  await resolvePaidStripeCheckoutAlerts({
    checkoutKeys: diamondDesc.keys,
    eventId: 'evt_Diam1',
    findOpen: async ({ value }) => (value === diamondDesc.primaryKey ? [901] : []),
    record: async (alerts) => {
      recordedTwins.push(...alerts);
      return [902];
    },
  });
  assert.equal(recordedTwins.length, 1);
  assert.equal(recordedTwins[0].source, VIP_WEBHOOK_ALERT_SOURCE);
  assert.equal(recordedTwins[0].alertname, PAID_CHECKOUT_UNCONFIRMED_ALERT);
  assert.equal(recordedTwins[0].status, 'resolved');
  assert.deepEqual(recordedTwins[0].payload.resolves_event_ids, [901]);

  // 5. Item 11: confirm-checkout route & UI wiring contract
  const confirmRouteSrc = readFileSync(join(ROOT, 'pages/api/store/vip/confirm-checkout.js'), 'utf8');
  const stripeRouteSrc = readFileSync(join(ROOT, 'pages/api/store/webhooks/stripe.js'), 'utf8');
  const storePageSrc = readFileSync(join(ROOT, 'pages/hub/diamond-store.js'), 'utf8');
  const vipGiftsUiSrc = readFileSync(join(ROOT, 'src/components/store/VipGifts.jsx'), 'utf8');
  assert.match(confirmRouteSrc, /confirmVerifiedVipCheckoutSession/);
  assert.match(confirmRouteSrc, /status\(400\)[\s\S]*not_vip_subscription_session/);
  assert.match(confirmRouteSrc, /status\(202\)/);
  assert.doesNotMatch(confirmRouteSrc, /apply_vip_subscription_projection/);
  assert.match(stripeRouteSrc, /export async function confirmVerifiedVipCheckoutSession/);
  assert.match(stripeRouteSrc, /Retry-After[\s\S]{0,40}120/);
  assert.match(storePageSrc, /\/api\/store\/vip\/confirm-checkout/);
  assert.match(storePageSrc, /getVerifiedCheckoutAuthorization/);
  assert.match(storePageSrc, /vipConfirmInFlightRef/);
  assert.match(vipGiftsUiSrc, /params\.get\(['"]gift['"]\)/);

  // 6. Phase 3: Stripe 2026-01-28.clover raw webhook payload compatibility
  settledFlag = true;
  const cloverInvoiceEvent = {
    id: 'evt_CloverInv1',
    type: 'invoice.payment_succeeded',
    data: {
      object: {
        id: 'in_Burst1',
        customer: 'cus_Burst1',
        livemode: false,
        status: 'paid',
        amount_paid: 1999,
        metadata: {}, // Clover sets empty top-level metadata while parent.subscription_details carries it!
        parent: {
          type: 'subscription_details',
          subscription_details: {
            subscription: 'sub_Burst1',
            metadata: { type: 'subscription', vip_tier: 'monthly' },
          },
        },
        lines: {
          has_more: false,
          data: [
            {
              period: { start: startSec, end: endSec },
              parent: {
                type: 'subscription_item_details',
                subscription_item_details: { subscription: 'sub_Burst1', proration: false },
              },
            },
          ],
        },
      },
    },
  };
  const coalescedCloverInv = await canCoalesceSettledVipWebhookBurst(mockDb, cloverInvoiceEvent);
  assert.equal(coalescedCloverInv?.coalesced, true, 'Clover invoice.payment_succeeded without invoice.paid boolean must coalesce when settled');

  const cloverSubEvent = {
    id: 'evt_CloverSub1',
    type: 'customer.subscription.updated',
    data: {
      object: {
        id: 'sub_Burst1',
        customer: 'cus_Burst1',
        latest_invoice: 'in_Burst1',
        livemode: false,
        status: 'active',
        cancel_at_period_end: false,
        items: {
          data: [{ current_period_start: startSec, current_period_end: endSec }],
        },
        metadata: { type: 'subscription', vip_tier: 'monthly' },
      },
    },
  };
  const coalescedCloverSub = await canCoalesceSettledVipWebhookBurst(mockDb, cloverSubEvent);
  assert.equal(coalescedCloverSub?.coalesced, true, 'Clover single-item subscription with items.data[0].current_period_* must coalesce');

  // Clover Commander renewal extraction + stripe_webhook_events settlement check + commanderEventSummary
  const cloverCmdEvent = {
    id: 'evt_CmdRenew1',
    type: 'invoice.payment_succeeded',
    data: {
      object: {
        id: 'in_CmdRenew1',
        object: 'invoice',
        customer: 'cus_Cmd1',
        status: 'paid',
        amount_paid: 9900,
        metadata: {},
        parent: {
          type: 'subscription_details',
          subscription_details: {
            subscription: 'sub_Cmd1',
            metadata: { app: 'club_commander', venue_id: 'venue_42', tier: 'pro' },
          },
        },
        lines: { data: [{ metadata: {} }] },
      },
    },
  };
  const cmdDesc = extractPaidNonVipStripeCheckout(cloverCmdEvent);
  assert.equal(cmdDesc?.product, 'commander');
  assert.equal(cmdDesc?.eventId, 'evt_CmdRenew1');
  assert.equal(
    await isPaidStripeCheckoutAlreadySettled(
      {
        from(table) {
          assert.equal(table, 'stripe_webhook_events', 'Commander settlement check must read stripe_webhook_events, never pre-existing active commander_subscriptions');
          return {
            select() { return this; },
            eq() { return this; },
            async maybeSingle() { return { data: { processing_status: 'processing' }, error: null }; },
          };
        },
      },
      cmdDesc
    ),
    false
  );
  const cmdSummary = commanderEventSummary(cloverCmdEvent);
  assert.equal(cmdSummary.invoice?.subscription_id, 'sub_Cmd1');
  const cmdSubSummary = commanderEventSummary({
    id: 'evt_CmdSub1',
    type: 'customer.subscription.updated',
    data: {
      object: {
        id: 'sub_Cmd1',
        object: 'subscription',
        status: 'active',
        customer: 'cus_Cmd1',
        metadata: { app: 'club_commander', venue_id: '42', tier: 'charity' },
        items: { data: [{ current_period_end: endSec, price: { unit_amount: 19900 } }] },
      },
    },
  });
  assert.equal(cmdSubSummary.subscription?.current_period_end, new Date(endSec * 1000).toISOString());

  // 7. Phase 3: resolvePaidVipWebhookAlerts closes both invoiceId and eventId open alerts in one :resolved twin
  const vipResolvedTwins = [];
  await resolvePaidVipWebhookAlerts({
    invoiceId: 'in_NonPromoYearly1',
    eventId: 'evt_EarlyFail1',
    findOpen: async ({ value }) => (value === 'in_NonPromoYearly1' ? [701] : value === 'evt_EarlyFail1' ? [702] : []),
    record: async (alerts) => {
      vipResolvedTwins.push(...alerts);
      return [800];
    },
  });
  assert.equal(vipResolvedTwins.length, 1);
  assert.equal(vipResolvedTwins[0].alertname, VIP_WEBHOOK_UNCONFIRMED_ALERT);
  assert.deepEqual(vipResolvedTwins[0].payload.resolves_event_ids, [701, 702]);

  // 8. Phase 3: favorable dispute closures (won, warning_closed, prevented) never revoke paid gifts or promos
  assert.equal(isDisputeFavorableClosure('won'), true);
  assert.equal(isDisputeFavorableClosure('warning_closed'), true);
  assert.equal(isDisputeFavorableClosure('prevented'), true);
  assert.equal(isDisputeFavorableClosure('lost'), false);

  assert.equal(
    await reconcileWonVipPromoDispute(
      disputeDb,
      { reviewStatus: 'warning_closed', invoiceId: 'in_WarnWin1', subscriptionId: 'sub_Win1', chargeId: 'ch_Win1' },
      'charge.dispute.closed'
    ),
    true
  );

  const giftReversalCalls = [];
  const giftDisputeDb = {
    from() {
      return {
        select() { return this; },
        eq() { return this; },
        async maybeSingle() {
          return {
            data: { id: '30000000-0000-0000-0000-000000000003', amount: 1999, method: 'card', status: 'disputed' },
            error: null,
          };
        },
      };
    },
    async rpc(name, args) {
      giftReversalCalls.push({ name, args });
      return { data: { success: true }, error: null };
    },
  };
  await reverseVipGift(
    giftDisputeDb,
    null,
    { id: 'dp_Warn1', payment_intent: 'pi_Gift1', amount: 1999, status: 'warning_closed' },
    'charge.dispute.closed'
  );
  assert.equal(giftReversalCalls[0]?.args?.p_dispute, 'won', 'warning_closed dispute on VIP Gift must restore available status as won, never lost');

  // 9. Phase 3: Kings Club Ad Offer paused breaker & :resolved twins
  const kcRpcCalls = [];
  const kcDb = {
    from(table) {
      return {
        select() { return this; },
        eq() { return this; },
        in() { return this; },
        is() { return this; },
        not() { return this; },
        gt() { return this; },
        lte() { return this; },
        gte() { return this; },
        order() { return this; },
        limit() {
          if (table === 'operational_alert_events') {
            return Promise.resolve({ data: [{ id: 551, event_key: 'midway_promo_wallet_low:2026-12-22' }], error: null });
          }
          if (table === 'sp_digest_settings') {
            return Promise.resolve({ data: [], error: null });
          }
          return Promise.resolve({ data: [], error: null });
        },
        then(resolve) {
          if (table === 'sp_digest_settings') return resolve({ data: [], error: null });
          return resolve({ data: [], error: null });
        },
        async maybeSingle() {
          if (table === 'union_wallets') return { data: { promo_wallet: 25000 }, error: null };
          return { data: { phone: '+13125550101', email_verified: true }, error: null };
        },
      };
    },
    auth: { admin: { async getUserById() { return { data: { user: { email_confirmed_at: '2026-12-22T00:00:00Z' } } }; } } },
    async rpc(name, args) {
      kcRpcCalls.push({ name, args });
      if (name === 'fn_claim_kings_club_ad_offer') {
        return { data: { success: false, status: 'manual_review', reason: 'offer_paused', offer_type: 'chips25', amount: 0 }, error: null };
      }
      return { data: 1, error: null };
    },
  };
  await attemptKingsClubAdOfferAutoPayout(kcDb, {
    userId: '40000000-0000-0000-0000-000000000004',
    explicitOffer: 'chips25',
  });
  assert.ok(
    kcRpcCalls.some(
      (c) =>
        c.name === 'fn_record_operational_alert' &&
        c.args?.p_alertname === 'KingsClubAdOfferNeedsReview' &&
        String(c.args?.p_event_key || '').startsWith('kc_ad_offer_breaker:paused:')
    ),
    'manual_review + offer_paused must record KingsClubAdOfferNeedsReview'
  );

  kcRpcCalls.length = 0;
  await runKingsClubAdOfferSweep(kcDb, { nowMs: Date.parse('2026-12-22T08:00:00Z') });
  assert.ok(
    kcRpcCalls.some(
      (c) =>
        c.name === 'fn_record_operational_alert' &&
        c.args?.p_status === 'resolved' &&
        Array.isArray(c.args?.p_payload?.resolves_event_ids) &&
        c.args.p_payload.resolves_event_ids.includes(551)
    ),
    'Healthy sweep must emit :resolved operational alert twins for open Kings Club firing rows'
  );
});
