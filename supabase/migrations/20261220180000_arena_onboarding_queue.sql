-- Tier 2. Keep work off the Auth and wallet rows. New jobs are created only by
-- distinct logins, a delivered welcome or the authenticated verification route.
BEGIN;
SET LOCAL lock_timeout = '2s';

CREATE TABLE public.arena_onboarding_deliveries (
  user_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('arena_support_welcome','kings_phone_offer',
    'arena_phone_reminder','arena_spin_reminder','arena_phone_reward','arena_welcome_back')),
  variant text NOT NULL CHECK (variant IN ('A','B')),
  created_at timestamptz NOT NULL DEFAULT now(),
  due_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','skipped','failed')),
  reason text, message_id uuid UNIQUE, decided_at timestamptz,
  PRIMARY KEY (user_id,kind),
  CHECK ((status='sent')=(message_id IS NOT NULL)),
  CHECK ((status='pending')=(decided_at IS NULL))
);
CREATE INDEX arena_onboarding_due ON public.arena_onboarding_deliveries(due_at) WHERE status='pending';
CREATE TABLE public.arena_onboarding_preferences (
  user_id uuid PRIMARY KEY,
  reminders_enabled boolean NOT NULL DEFAULT true,
  locale text CHECK (locale IN ('en','es','pt','fr')),
  timezone text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.arena_onboarding_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arena_onboarding_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.arena_onboarding_deliveries FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON TABLE public.arena_onboarding_preferences FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON TABLE public.arena_onboarding_deliveries TO service_role;
GRANT SELECT ON TABLE public.arena_onboarding_preferences TO service_role;

-- Existing promo history omits some valid short international numbers.
-- Preserve the first normalized binding privately for new verifications.
-- A binding is evidence of a verification only, never a payment.
CREATE TABLE public.arena_phone_bindings(
  user_id uuid PRIMARY KEY, phone_hash text NOT NULL
);
CREATE INDEX arena_phone_binding_lookup ON public.arena_phone_bindings(phone_hash);
ALTER TABLE public.arena_phone_bindings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.arena_phone_bindings FROM PUBLIC,anon,authenticated,service_role;

DO $post$
DECLARE t regclass;
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.arena_phone_bindings'::regclass)
      OR has_table_privilege('anon','public.arena_phone_bindings','INSERT,SELECT,UPDATE,DELETE')
      OR has_table_privilege('authenticated','public.arena_phone_bindings','INSERT,SELECT,UPDATE,DELETE')
      OR has_table_privilege('service_role','public.arena_phone_bindings','INSERT,SELECT,UPDATE,DELETE')
      THEN RAISE EXCEPTION 'Unexpected binding access'; END IF;
  FOREACH t IN ARRAY ARRAY['public.arena_onboarding_preferences'::regclass,
                            'public.arena_onboarding_deliveries'::regclass] LOOP
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid=t)
       OR has_table_privilege('anon',t,'INSERT,SELECT,UPDATE,DELETE')
       OR has_table_privilege('authenticated',t,'INSERT,SELECT,UPDATE,DELETE')
       OR NOT has_table_privilege('service_role',t,'SELECT')
       OR has_table_privilege('service_role',t,'INSERT,UPDATE,DELETE') THEN
      RAISE EXCEPTION 'Unexpected onboarding access on %',t;
    END IF;
  END LOOP;
END $post$;
COMMIT;
