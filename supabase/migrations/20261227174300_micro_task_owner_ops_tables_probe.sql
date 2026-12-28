CREATE TABLE public.micro_task_partner_kills (
  provider text PRIMARY KEY,
  killed boolean NOT NULL DEFAULT false,
  reason text,
  killed_at timestamptz,
  killed_by uuid,
  restored_at timestamptz,
  restored_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.micro_task_partner_kill_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  action text NOT NULL CHECK (action IN ('kill', 'restore')),
  reason text,
  actor uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.offerwall_partner_weekly_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  week_start date NOT NULL,
  reported_revenue_usd numeric NOT NULL,
  reported_diamonds integer,
  reported_reversals_usd numeric,
  notes text,
  entered_by uuid,
  entered_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL DEFAULT 'owner_entered',
  CONSTRAINT offerwall_partner_weekly_reports_monday CHECK (EXTRACT(ISODOW FROM week_start) = 1),
  CONSTRAINT offerwall_partner_weekly_reports_provider_week UNIQUE (provider, week_start)
);
CREATE TABLE public.offerwall_weekly_payout_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  week_start date NOT NULL,
  provider text NOT NULL,
  ledger_revenue_usd numeric NOT NULL,
  ledger_diamonds integer NOT NULL,
  ledger_reversals_usd numeric NOT NULL,
  reported_revenue_usd numeric,
  reported_diamonds integer,
  reported_reversals_usd numeric,
  source text NOT NULL,
  status text NOT NULL,
  flagged boolean NOT NULL DEFAULT false,
  delta_usd numeric,
  matched_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT offerwall_weekly_payout_matches_provider_week UNIQUE (provider, week_start)
);
CREATE TABLE public.offerwall_weekly_owner_summaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  week_start date NOT NULL UNIQUE,
  payload jsonb NOT NULL,
  emailed_at timestamptz,
  email_ok boolean,
  email_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.micro_task_partner_kills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.micro_task_partner_kill_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offerwall_partner_weekly_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offerwall_weekly_payout_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offerwall_weekly_owner_summaries ENABLE ROW LEVEL SECURITY;