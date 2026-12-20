-- Tier 2 | Codex | One delivery receipt per player. Separate from live
-- login counts so delivery never locks authentication or any gameplay row.
BEGIN;
SET LOCAL lock_timeout='2s';
CREATE TABLE public.arena_login_welcomes (
  user_id uuid PRIMARY KEY,
  arena_welcome_due timestamptz NOT NULL,
  arena_welcome_message uuid,
  arena_welcome_result text,
  CHECK ((arena_welcome_result IS NOT DISTINCT FROM 'sent') = (arena_welcome_message IS NOT NULL))
);
CREATE INDEX arena_login_welcomes_due ON public.arena_login_welcomes(arena_welcome_due)
  WHERE arena_welcome_result IS NULL;
ALTER TABLE public.arena_login_welcomes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.arena_login_welcomes FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.arena_login_welcomes TO service_role;
DO $post$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.arena_login_welcomes'::regclass)
     OR has_table_privilege('anon','public.arena_login_welcomes','SELECT')
     OR has_table_privilege('authenticated','public.arena_login_welcomes','INSERT,SELECT,UPDATE,DELETE')
     OR NOT has_table_privilege('service_role','public.arena_login_welcomes','SELECT') THEN
    RAISE EXCEPTION 'Unexpected Arena welcome permissions';
  END IF;
END $post$;
COMMIT;
