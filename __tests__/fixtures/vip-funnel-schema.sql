-- The columns fn_vip_funnel_report reads, with production's types (2026-12-23).
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
CREATE SCHEMA smarter_private;
CREATE TABLE public.profiles (id uuid PRIMARY KEY, is_horse boolean, is_test boolean);
-- Production's view also reads auth.users and the certification list; what this
-- report depends on is that it goes through the view and never past it.
CREATE VIEW smarter_private.sp_real_humans AS
  SELECT p.id FROM public.profiles p WHERE NOT COALESCE(p.is_horse, false) AND NOT COALESCE(p.is_test, false);
CREATE TABLE public.vip_signup_promo_awards (user_id uuid PRIMARY KEY, stripe_subscription_id text, stripe_invoice_id text, amount_paid_cents integer, paid_at timestamptz, reversed_at timestamptz);
CREATE TABLE public.vip_renewal_promo_awards (stripe_invoice_id text PRIMARY KEY, user_id uuid, amount_paid_cents integer, paid_at timestamptz, reversed_at timestamptz);
CREATE TABLE public.vip_paid_invoice_terms (stripe_invoice_id text PRIMARY KEY, user_id uuid, kind text, period_end timestamptz);
CREATE TABLE public.vip_subscriptions (user_id uuid UNIQUE, status text, cancel_at_period_end boolean, canceled_at timestamptz, cancel_reason text);
CREATE TABLE public.vip_feature_usage_monthly (user_id uuid, feature text, month text, usage_count integer);
CREATE TABLE public.throw_usage (user_id uuid, created_at timestamptz);
CREATE TABLE public.marketplace_funnel_events (event_id uuid UNIQUE, event_name text, properties jsonb, created_at timestamptz DEFAULT now());
CREATE TABLE public.diamond_purchases (user_id uuid, status text, metadata jsonb);
CREATE TABLE public.table_seats (user_id uuid, joined_at timestamptz);
CREATE TABLE public.cash_player_session (player_id uuid, opened_at timestamptz);
CREATE TABLE public.tournament_players (user_id uuid, registered_at timestamptz, table_id uuid);
