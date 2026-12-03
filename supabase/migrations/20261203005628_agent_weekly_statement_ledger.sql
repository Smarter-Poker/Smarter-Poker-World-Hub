-- 20261203005628_agent_weekly_statement_ledger.sql
-- TIER 3: storage for the weekly agent statement delivery. Two new, empty
-- ledgers only; no existing relation is altered, referenced or locked. The
-- readers, the delivery job and its schedule follow in
-- 20261203005629_agent_weekly_statement_card_and_monday_delivery.sql.
BEGIN;

DO $$ BEGIN
 IF to_regclass('public.agent_weekly_statement_deliveries') IS NOT NULL
 OR to_regclass('public.agent_weekly_statement_runs') IS NOT NULL
 THEN RAISE EXCEPTION 'Agent weekly statement ledger already installed'; END IF;
END $$;

-- 1. Idempotent delivery ledger: one statement per agent, club and week.
-- No foreign keys: the ledger stands alone and locks nothing else.
CREATE TABLE public.agent_weekly_statement_deliveries(
 agent_user_id uuid NOT NULL,
 club_id uuid NOT NULL,
 period_start timestamptz NOT NULL,
 period_end timestamptz NOT NULL,
 conversation_id uuid NOT NULL,
 message_id uuid NOT NULL UNIQUE,
 notification_id uuid NOT NULL,
 bottom_line jsonb NOT NULL,
 delivered_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(agent_user_id,club_id,period_end),
 CHECK(period_end>period_start)
);
CREATE INDEX agent_weekly_statement_deliveries_week ON public.agent_weekly_statement_deliveries(period_end,club_id);
ALTER TABLE public.agent_weekly_statement_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.agent_weekly_statement_deliveries FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.agent_weekly_statement_deliveries TO service_role;

-- One row per week the scheduler looked at: attempts and outcome.
CREATE TABLE public.agent_weekly_statement_runs(
 period_end timestamptz PRIMARY KEY,
 period_start timestamptz NOT NULL,
 attempts integer NOT NULL DEFAULT 0,
 first_attempt_at timestamptz NOT NULL DEFAULT now(),
 last_attempt_at timestamptz NOT NULL DEFAULT now(),
 last_result jsonb NOT NULL DEFAULT '{}'::jsonb,
 completed_at timestamptz
);
ALTER TABLE public.agent_weekly_statement_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.agent_weekly_statement_runs FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.agent_weekly_statement_runs TO service_role;

DO $$ BEGIN
 IF to_regclass('public.agent_weekly_statement_deliveries') IS NULL OR to_regclass('public.agent_weekly_statement_runs') IS NULL
 OR has_table_privilege('authenticated','public.agent_weekly_statement_deliveries','SELECT')
 OR has_table_privilege('anon','public.agent_weekly_statement_deliveries','SELECT')
 OR has_table_privilege('authenticated','public.agent_weekly_statement_runs','SELECT')
 OR NOT has_table_privilege('service_role','public.agent_weekly_statement_deliveries','SELECT')
 OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.agent_weekly_statement_deliveries'::regclass)
 OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.agent_weekly_statement_runs'::regclass)
 THEN RAISE EXCEPTION 'Agent weekly statement ledger assertion failed'; END IF;
END $$;

COMMIT;
-- ROLLBACK (only after 20261203005629 is rolled back):
-- BEGIN;
-- DROP TABLE public.agent_weekly_statement_runs;
-- DROP TABLE public.agent_weekly_statement_deliveries;
-- COMMIT;
