-- Synthetic, disposable PostgreSQL fixture. Never run against a deployed DB.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE SCHEMA smarter_private;
CREATE SCHEMA supabase_migrations;
CREATE TABLE supabase_migrations.schema_migrations(version text PRIMARY KEY);
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY, username text, diamonds bigint DEFAULT 0,
  diamond_balance bigint DEFAULT 0, is_vip boolean DEFAULT false,
  vip_tier text, vip_expires_at timestamptz, is_admin boolean DEFAULT false
);
CREATE TABLE public.diamond_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,type text,transaction_type text,
  source text,issuance_class text,amount bigint,balance_after bigint,
  reference_id text,metadata jsonb DEFAULT '{}',created_at timestamptz
);
-- Intentionally nonunique reference index: the reader must detect duplicate
-- evidence even in a damaged fixture. Production additionally enforces uniqueness.
CREATE INDEX ON public.diamond_transactions(reference_id);
CREATE INDEX ON public.diamond_transactions(user_id,created_at DESC);
CREATE INDEX ON public.diamond_transactions(created_at DESC,id DESC);
CREATE TABLE public.diamond_reward_catalog (
  action_key text PRIMARY KEY, counts_toward_daily_cap boolean
);
CREATE TABLE public.diamond_reward_budgets (
  period text,engine text,budget_diamonds bigint,spent_diamonds bigint DEFAULT 0,
  PRIMARY KEY(period,engine)
);
CREATE TABLE public.ca_diamond_engine_spend (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,period text,engine text,user_id uuid,
  amount bigint,journal_id uuid,at timestamptz
);
CREATE TABLE public.training_user_achievements (
  id uuid DEFAULT gen_random_uuid(),user_id uuid,achievement_id text,achievement_key text,
  progress numeric,target numeric,unlocked boolean,unlocked_at timestamptz
);
CREATE TABLE smarter_private.daily_v1_answers (
  user_id uuid,reward_date date,objective smallint,owner text,
  PRIMARY KEY(user_id,reward_date,objective)
);
CREATE TABLE smarter_private.daily_v1_days (
  user_id uuid,lane text,reward_date date,diamonds smallint,funding_reason text,items text[],
  PRIMARY KEY(user_id,lane,reward_date)
);
CREATE TABLE public.ca_diamond_adjustment_receipts (
  adjustment_id uuid PRIMARY KEY,target_kind text,target_id uuid,amount numeric,
  settled_at timestamptz,receipt jsonb
);
CREATE TABLE public.ca_mint_ledger (
  id uuid DEFAULT gen_random_uuid(),op_id text,asset text,action text,
  holder_type text,holder_id uuid,amount numeric,diamond_tx_id uuid
);
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon,authenticated,service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA smarter_private FROM anon,authenticated,service_role;
