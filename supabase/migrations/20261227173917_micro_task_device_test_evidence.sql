-- TIER: 2
-- AUTHOR: World Hub
-- AFFECTS: public.micro_task_device_test_evidence
-- IRREVERSIBLE: no
-- WHY: Real-device Micro Tasks certification must stay off until a real phone
-- records one no-spend game offer and one survey. Simulated rows are stored as
-- evidence and never count as a pass.
-- HOW: One append-only evidence table. Players cannot read or write it.
-- The service role inserts and reads. Account close deletes the test account rows.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '8s';

CREATE TABLE IF NOT EXISTS public.micro_task_device_test_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('no_spend_game', 'survey')),
  outcome text NOT NULL CHECK (outcome IN ('completed', 'screened_out', 'abandoned', 'blocked')),
  device_class text NOT NULL CHECK (device_class IN ('ios', 'android')),
  spent boolean NOT NULL DEFAULT false,
  real_device boolean NOT NULL DEFAULT false,
  simulated boolean NOT NULL DEFAULT false,
  offer_id text,
  provider text,
  notes text,
  user_agent text,
  country text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT micro_task_device_test_no_spend CHECK (kind <> 'no_spend_game' OR spent = false),
  CONSTRAINT micro_task_device_test_not_both CHECK (NOT (real_device AND simulated))
);

CREATE INDEX IF NOT EXISTS micro_task_device_test_evidence_user_created
  ON public.micro_task_device_test_evidence (user_id, created_at DESC);

ALTER TABLE public.micro_task_device_test_evidence ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.micro_task_device_test_evidence FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, DELETE ON public.micro_task_device_test_evidence TO service_role;

DO $$
BEGIN
  IF to_regclass('public.micro_task_device_test_evidence') IS NULL THEN
    RAISE EXCEPTION 'micro_task_device_test_evidence was not created';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.micro_task_device_test_evidence'::regclass) THEN
    RAISE EXCEPTION 'post-apply failed: micro_task_device_test_evidence row level security is off';
  END IF;
  IF has_table_privilege('authenticated', 'public.micro_task_device_test_evidence', 'SELECT')
     OR has_table_privilege('anon', 'public.micro_task_device_test_evidence', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.micro_task_device_test_evidence', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.micro_task_device_test_evidence', 'INSERT')
     OR NOT has_table_privilege('service_role', 'public.micro_task_device_test_evidence', 'DELETE')
     OR has_table_privilege('service_role', 'public.micro_task_device_test_evidence', 'UPDATE')
     OR has_table_privilege('service_role', 'public.micro_task_device_test_evidence', 'TRUNCATE') THEN
    RAISE EXCEPTION 'post-apply failed: micro_task_device_test_evidence grants are not the declared boundary';
  END IF;
END $$;

COMMIT;
