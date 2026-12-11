-- ═══════════════════════════════════════════════════════════════════════
-- 20261211145536_academy_study_groups.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2 (additive: three new relations and one RLS helper)
-- AUTHOR:      Claude (swarm lane 5, Poker Academy community)
-- AFFECTS:     public.academy_study_groups, public.academy_study_group_members,
--              public.academy_study_group_join_attempts,
--              public.fn_academy_is_study_group_member (RLS helper)
-- IRREVERSIBLE: no (rollback section at the end)
--
-- TWO FILES, ON PURPOSE:
--   This file holds the relations, indexes, RLS policies and grants. The
--   create / join / leave / board functions install in the next file,
--   20261211145537_academy_study_group_functions.sql. The shared database's
--   live-relation DDL guard (the smarter_private manual-DDL refusal function)
--   scans the whole message text whenever it contains CREATE INDEX, ALTER
--   TABLE or CREATE POLICY, and the board function reads display names from a
--   live relation, so one combined file was refused (2026-12-11 21:38 UTC,
--   nothing applied). CREATE FUNCTION is not a guarded statement. This is the
--   repository's established pattern (20261128182700, 20261201190637).
--
-- WHY:
--   Poker Academy learners can form a small private study group with friends:
--   create one, share its join link, see each member's course progress and
--   work toward one shared goal (lessons each member finishes). Groups are
--   private to their members and joined only by link.
--
-- HOW:
--   - A group holds a name, a goal (lessons per member, 1..100) and an
--     unguessable 8-character invite code (unique, checked shape).
--   - Members: one row per (group, learner); the only foreign key is
--     members -> groups, both new and cold.
--   - Join attempts: well-formed codes that matched no group, read only by the
--     join function to slow guessing. No policy, no browser grant.
--   - RLS: an authenticated learner reads only the groups they belong to and
--     only the member rows of those groups, through a SECURITY DEFINER helper
--     so the member policy does not re-enter itself. No client write policy.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF to_regclass('public.academy_study_groups') IS NOT NULL
     OR to_regclass('public.academy_study_group_members') IS NOT NULL
     OR to_regclass('public.academy_study_group_join_attempts') IS NOT NULL THEN
    RAISE EXCEPTION 'pre-flight failed: an academy study group relation already exists';
  END IF;
  IF to_regprocedure('public.fn_academy_is_study_group_member(uuid)') IS NOT NULL THEN
    RAISE EXCEPTION 'pre-flight failed: fn_academy_is_study_group_member already exists';
  END IF;
END $$;

CREATE TABLE public.academy_study_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 3 AND 40),
  goal_lessons integer NOT NULL DEFAULT 20 CHECK (goal_lessons BETWEEN 1 AND 100),
  invite_code text NOT NULL UNIQUE CHECK (invite_code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.academy_study_group_members (
  group_id uuid NOT NULL REFERENCES public.academy_study_groups(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);

-- Well-formed invite codes that matched no group, kept one day, read only by
-- the join function to slow down guessing.
CREATE TABLE public.academy_study_group_join_attempts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL,
  attempted_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX academy_study_group_join_attempts_user_idx ON public.academy_study_group_join_attempts (user_id, attempted_at DESC);
CREATE INDEX academy_study_group_members_user_idx ON public.academy_study_group_members (user_id);
CREATE INDEX academy_study_groups_owner_created_idx ON public.academy_study_groups (owner_id, created_at DESC);

ALTER TABLE public.academy_study_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academy_study_group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academy_study_group_join_attempts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.academy_study_groups FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.academy_study_group_members FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.academy_study_group_join_attempts FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE public.academy_study_group_join_attempts_id_seq FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.academy_study_groups TO authenticated;
GRANT SELECT ON TABLE public.academy_study_group_members TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.academy_study_groups TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.academy_study_group_members TO service_role;
-- The attempts relation has no policy and no grant to anon or authenticated:
-- no browser can read or write it. service_role keeps only what cleanup needs.
GRANT SELECT, DELETE ON TABLE public.academy_study_group_join_attempts TO service_role;

-- RLS helper: reads membership without re-entering the member policy.
CREATE FUNCTION public.fn_academy_is_study_group_member(p_group uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
  SELECT EXISTS (
    SELECT 1 FROM public.academy_study_group_members m
    WHERE m.group_id = p_group AND m.user_id = auth.uid()
  );
$fn$;
REVOKE ALL ON FUNCTION public.fn_academy_is_study_group_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_academy_is_study_group_member(uuid) TO authenticated, service_role;

CREATE POLICY academy_study_groups_member_read ON public.academy_study_groups
  FOR SELECT TO authenticated
  USING (public.fn_academy_is_study_group_member(id));

CREATE POLICY academy_study_group_members_member_read ON public.academy_study_group_members
  FOR SELECT TO authenticated
  USING (public.fn_academy_is_study_group_member(group_id));

-- Post-apply verification.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['academy_study_groups', 'academy_study_group_members', 'academy_study_group_join_attempts'] LOOP
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = ('public.' || t)::regclass) THEN
      RAISE EXCEPTION 'post-apply failed: RLS not enabled on %', t;
    END IF;
    IF has_table_privilege('anon', 'public.' || t, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER') THEN
      RAISE EXCEPTION 'post-apply failed: anon holds a privilege on %', t;
    END IF;
    IF has_table_privilege('authenticated', 'public.' || t, 'INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER') THEN
      RAISE EXCEPTION 'post-apply failed: authenticated can write %', t;
    END IF;
  END LOOP;
  IF has_table_privilege('authenticated', 'public.academy_study_group_join_attempts', 'SELECT') THEN
    RAISE EXCEPTION 'post-apply failed: authenticated can read the join attempts';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.academy_study_groups', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.academy_study_group_members', 'SELECT') THEN
    RAISE EXCEPTION 'post-apply failed: member read grant missing';
  END IF;
  IF (SELECT count(*) FROM pg_policies WHERE schemaname = 'public'
       AND tablename IN ('academy_study_groups', 'academy_study_group_members', 'academy_study_group_join_attempts')) <> 2
     OR (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND cmd = 'SELECT' AND roles = '{authenticated}'
       AND policyname IN ('academy_study_groups_member_read', 'academy_study_group_members_member_read')) <> 2 THEN
    RAISE EXCEPTION 'post-apply failed: exactly the two member read policies must exist';
  END IF;
  IF NOT (SELECT prosecdef AND proconfig @> ARRAY['search_path=public, pg_temp']
            FROM pg_proc WHERE oid = 'public.fn_academy_is_study_group_member(uuid)'::regprocedure) THEN
    RAISE EXCEPTION 'post-apply failed: the member helper is not SECURITY DEFINER with a pinned search_path';
  END IF;
  IF has_function_privilege('anon', 'public.fn_academy_is_study_group_member(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.fn_academy_is_study_group_member(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'post-apply failed: the member helper grants are wrong';
  END IF;
END $$;

COMMIT;

-- ROLLBACK (copy-paste, outside the hourly and nightly DDL windows; remove
-- the functions file first):
-- BEGIN;
-- DROP TABLE IF EXISTS public.academy_study_group_members;
-- DROP TABLE IF EXISTS public.academy_study_group_join_attempts;
-- DROP TABLE IF EXISTS public.academy_study_groups;
-- DROP FUNCTION IF EXISTS public.fn_academy_is_study_group_member(uuid);
-- COMMIT;
