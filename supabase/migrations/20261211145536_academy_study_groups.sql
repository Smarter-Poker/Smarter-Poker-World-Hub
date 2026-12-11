-- ═══════════════════════════════════════════════════════════════════════
-- 20261211145536_academy_study_groups.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2 (additive: three new tables, five new functions)
-- AUTHOR:      Claude (swarm lane 5, Poker Academy community)
-- AFFECTS:     public.academy_study_groups, public.academy_study_group_members,
--              public.academy_study_group_join_attempts,
--              public.fn_academy_study_group_create / _join / _leave / _board,
--              public.fn_academy_is_study_group_member (RLS helper)
-- IRREVERSIBLE: no (rollback section at the end)
--
-- WHY:
--   Poker Academy learners can form a small private study group with friends:
--   create one, share its join link, see each member's course progress and
--   streak, and work toward one shared goal (lessons each member finishes).
--   The existing training_study_groups are a PUBLIC directory of strategy
--   groups (format, stakes, schedule) that anyone can browse; an Academy
--   group is private to its members and joined only by its link, so it gets
--   its own two tables rather than a visibility flag bolted onto those.
--
-- HOW:
--   - Groups hold a name, a goal (lessons per member, 1..100) and an
--     unguessable 8-character invite code. At most 8 members per group; a
--     learner belongs to at most 3 groups and creates at most 3 per day.
--   - Every write goes through a SECURITY DEFINER function that takes the
--     user id the API read from the verified JWT. Join locks the group row,
--     so two simultaneous joins cannot pass the 8-member cap.
--   - The invite code is 8 characters from a 32-letter alphabet (40 bits)
--     drawn from gen_random_uuid(). Guessing is also rate limited in the
--     database, because the API's limiter lives in one server's memory: a
--     well-formed code that matches no group is written to
--     academy_study_group_join_attempts, and a learner with 10 misses in the
--     last hour is refused (slow_down) before any further lookup, right code
--     or not. Rows older than a day are removed as the learner tries again.
--   - RLS: an authenticated user can read only the groups they belong to and
--     only the member rows of those groups. No client write policy exists;
--     the functions are executable by service_role only.
--   - The board returns, for each member, only a display name (display
--     name, username or alias, else "Player #<number>", the order Messenger
--     uses; never the full name) plus lessons finished and Course 1 lessons
--     finished. No user id, avatar, email or activity time leaves it.
--   - No foreign key onto a hot table: member/owner ids are plain uuids and
--     the only foreign key is members -> groups (both new and cold).
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF to_regclass('public.academy_study_groups') IS NOT NULL
     OR to_regclass('public.academy_study_group_members') IS NOT NULL
     OR to_regclass('public.academy_study_group_join_attempts') IS NOT NULL THEN
    RAISE EXCEPTION 'pre-flight failed: an academy study group table already exists';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
              WHERE n.nspname = 'public'
                AND p.proname IN ('fn_academy_is_study_group_member', 'fn_academy_study_group_create',
                                  'fn_academy_study_group_join', 'fn_academy_study_group_leave',
                                  'fn_academy_study_group_board')) THEN
    RAISE EXCEPTION 'pre-flight failed: an academy study group function already exists';
  END IF;
  IF (SELECT count(*) FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'profiles'
         AND column_name IN ('id', 'display_name', 'username', 'alias', 'player_number')) <> 5 THEN
    RAISE EXCEPTION 'pre-flight failed: profiles is missing a display-name column';
  END IF;
  IF to_regclass('public.academy_enrollments') IS NULL OR to_regclass('public.academy_lesson_progress') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: academy progress tables missing';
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
-- The attempts table has no policy and no grant to anon or authenticated: no
-- browser can read or write it. service_role keeps only what cleanup needs.
GRANT SELECT, DELETE ON TABLE public.academy_study_group_join_attempts TO service_role;

-- RLS helper: reads membership without re-entering the member table's policy.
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

-- Create a group; the creator is its first member.
CREATE FUNCTION public.fn_academy_study_group_create(p_user uuid, p_name text, p_goal_lessons integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_name text := btrim(coalesce(p_name, ''));
  v_goal integer := coalesce(p_goal_lessons, 20);
  v_code text;
  v_id uuid;
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_hash text;
  i integer;
  attempt integer;
BEGIN
  IF p_user IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'not_signed_in'); END IF;
  IF char_length(v_name) NOT BETWEEN 3 AND 40 THEN RETURN jsonb_build_object('ok', false, 'error', 'bad_name'); END IF;
  IF v_goal NOT BETWEEN 1 AND 100 THEN RETURN jsonb_build_object('ok', false, 'error', 'bad_goal'); END IF;
  -- Serialise this learner's creates so the caps below cannot be raced.
  PERFORM pg_advisory_xact_lock(hashtextextended('academy_study_group:' || p_user::text, 0));
  IF (SELECT count(*) FROM public.academy_study_group_members WHERE user_id = p_user) >= 3 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'too_many_groups');
  END IF;
  IF (SELECT count(*) FROM public.academy_study_groups WHERE owner_id = p_user AND created_at > now() - interval '1 day') >= 3 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'too_many_created_today');
  END IF;
  FOR attempt IN 1..8 LOOP
    v_hash := md5(gen_random_uuid()::text || clock_timestamp()::text);
    v_code := '';
    FOR i IN 1..8 LOOP
      v_code := v_code || substr(v_alphabet, 1 + (get_byte(decode(substr(v_hash, i * 2 - 1, 2), 'hex'), 0) % 32), 1);
    END LOOP;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.academy_study_groups WHERE invite_code = v_code);
    v_code := NULL;
  END LOOP;
  IF v_code IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'try_again'); END IF;
  INSERT INTO public.academy_study_groups (owner_id, name, goal_lessons, invite_code)
  VALUES (p_user, v_name, v_goal, v_code)
  RETURNING id INTO v_id;
  INSERT INTO public.academy_study_group_members (group_id, user_id) VALUES (v_id, p_user);
  RETURN jsonb_build_object('ok', true, 'group_id', v_id, 'invite_code', v_code);
END;
$fn$;

-- Join by invite code. Idempotent for an existing member.
CREATE FUNCTION public.fn_academy_study_group_join(p_user uuid, p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_group public.academy_study_groups%ROWTYPE;
BEGIN
  IF p_user IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'not_signed_in'); END IF;
  IF v_code !~ '^[A-HJ-NP-Z2-9]{8}$' THEN RETURN jsonb_build_object('ok', false, 'error', 'not_found'); END IF;
  -- One lock per learner, always taken before the group row: it serialises
  -- this learner's tries, so neither the miss count nor the caps can be raced.
  PERFORM pg_advisory_xact_lock(hashtextextended('academy_study_group:' || p_user::text, 0));
  IF (SELECT count(*) FROM public.academy_study_group_join_attempts
       WHERE user_id = p_user AND attempted_at > now() - interval '1 hour') >= 10 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'slow_down');
  END IF;
  SELECT * INTO v_group FROM public.academy_study_groups WHERE invite_code = v_code FOR UPDATE;
  IF NOT FOUND THEN
    DELETE FROM public.academy_study_group_join_attempts
     WHERE user_id = p_user AND attempted_at < now() - interval '1 day';
    INSERT INTO public.academy_study_group_join_attempts (user_id) VALUES (p_user);
    RETURN jsonb_build_object('ok', false, 'error', 'not_found');
  END IF;
  IF EXISTS (SELECT 1 FROM public.academy_study_group_members WHERE group_id = v_group.id AND user_id = p_user) THEN
    RETURN jsonb_build_object('ok', true, 'group_id', v_group.id, 'already_member', true);
  END IF;
  IF (SELECT count(*) FROM public.academy_study_group_members WHERE user_id = p_user) >= 3 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'too_many_groups');
  END IF;
  IF (SELECT count(*) FROM public.academy_study_group_members WHERE group_id = v_group.id) >= 8 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'group_full');
  END IF;
  INSERT INTO public.academy_study_group_members (group_id, user_id) VALUES (v_group.id, p_user);
  RETURN jsonb_build_object('ok', true, 'group_id', v_group.id, 'already_member', false);
END;
$fn$;

-- Leave a group. The earliest remaining member inherits ownership; the last
-- member leaving removes the group.
CREATE FUNCTION public.fn_academy_study_group_leave(p_user uuid, p_group uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_group public.academy_study_groups%ROWTYPE;
  v_next uuid;
BEGIN
  IF p_user IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'not_signed_in'); END IF;
  IF p_group IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'not_found'); END IF;
  SELECT * INTO v_group FROM public.academy_study_groups WHERE id = p_group FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'not_found'); END IF;
  DELETE FROM public.academy_study_group_members WHERE group_id = p_group AND user_id = p_user;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'not_member'); END IF;
  SELECT user_id INTO v_next FROM public.academy_study_group_members
   WHERE group_id = p_group ORDER BY joined_at, user_id LIMIT 1;
  IF v_next IS NULL THEN
    DELETE FROM public.academy_study_groups WHERE id = p_group;
    RETURN jsonb_build_object('ok', true, 'group_removed', true);
  END IF;
  IF v_group.owner_id = p_user THEN
    UPDATE public.academy_study_groups SET owner_id = v_next WHERE id = p_group;
  END IF;
  RETURN jsonb_build_object('ok', true, 'group_removed', false);
END;
$fn$;

-- The learner's groups with each member's progress. Only groups the learner
-- belongs to are returned, and for each member only a display name and two
-- lesson counts: no user id, avatar, email, full name or activity time.
CREATE FUNCTION public.fn_academy_study_group_board(p_user uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
  SELECT coalesce(jsonb_agg(g ORDER BY g->>'created_at'), '[]'::jsonb)
  FROM (
    SELECT jsonb_build_object(
      'id', sg.id,
      'name', sg.name,
      'goal_lessons', sg.goal_lessons,
      'invite_code', sg.invite_code,
      'is_owner', sg.owner_id = p_user,
      'created_at', sg.created_at,
      'members', (
        SELECT coalesce(jsonb_agg(jsonb_build_object(
          'is_you', m.user_id = p_user,
          'is_owner', m.user_id = sg.owner_id,
          'name', coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(p.username), ''), nullif(btrim(p.alias), ''),
                           'Player #' || nullif(btrim(p.player_number), ''), 'Player'),
          'lessons_done', coalesce(lp.done, 0),
          'course1_done', coalesce(lp.course1, 0)
        ) ORDER BY coalesce(lp.done, 0) DESC, m.joined_at, m.user_id), '[]'::jsonb)
        FROM public.academy_study_group_members m
        LEFT JOIN public.profiles p ON p.id = m.user_id
        LEFT JOIN LATERAL (
          SELECT count(*) FILTER (WHERE x.status = 'completed') AS done,
                 count(*) FILTER (WHERE x.status = 'completed' AND x.lesson_id LIKE 'lesson-1-%') AS course1
          FROM public.academy_lesson_progress x WHERE x.user_id = m.user_id
        ) lp ON true
        WHERE m.group_id = sg.id
      )
    ) AS g
    FROM public.academy_study_groups sg
    WHERE p_user IS NOT NULL AND EXISTS (SELECT 1 FROM public.academy_study_group_members me WHERE me.group_id = sg.id AND me.user_id = p_user)
  ) q;
$fn$;

REVOKE ALL ON FUNCTION public.fn_academy_study_group_create(uuid, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_academy_study_group_join(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_academy_study_group_leave(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_academy_study_group_board(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_academy_study_group_create(uuid, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_academy_study_group_join(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_academy_study_group_leave(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_academy_study_group_board(uuid) TO service_role;

-- Post-apply verification.
DO $$
DECLARE
  t text;
  f regprocedure;
  r text;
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
  FOREACH f IN ARRAY ARRAY[
    'public.fn_academy_study_group_create(uuid, text, integer)'::regprocedure,
    'public.fn_academy_study_group_join(uuid, text)'::regprocedure,
    'public.fn_academy_study_group_leave(uuid, uuid)'::regprocedure,
    'public.fn_academy_study_group_board(uuid)'::regprocedure,
    'public.fn_academy_is_study_group_member(uuid)'::regprocedure
  ] LOOP
    IF NOT (SELECT prosecdef AND proconfig @> ARRAY['search_path=public, pg_temp'] FROM pg_proc WHERE oid = f) THEN
      RAISE EXCEPTION 'post-apply failed: % is not SECURITY DEFINER with a pinned search_path', f;
    END IF;
    IF has_function_privilege('anon', f, 'EXECUTE') OR has_function_privilege('public', f, 'EXECUTE') THEN
      RAISE EXCEPTION 'post-apply failed: % is callable by anon or PUBLIC', f;
    END IF;
    IF NOT has_function_privilege('service_role', f, 'EXECUTE') THEN
      RAISE EXCEPTION 'post-apply failed: % is not callable by service_role', f;
    END IF;
    IF f <> 'public.fn_academy_is_study_group_member(uuid)'::regprocedure
       AND has_function_privilege('authenticated', f, 'EXECUTE') THEN
      RAISE EXCEPTION 'post-apply failed: % must not be callable by authenticated', f;
    END IF;
  END LOOP;
  IF NOT has_function_privilege('authenticated', 'public.fn_academy_is_study_group_member(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'post-apply failed: the member read policies cannot call their helper';
  END IF;
  -- Behaviour: an unknown learner has no board, and a malformed code finds nothing.
  IF public.fn_academy_study_group_board(gen_random_uuid()) <> '[]'::jsonb THEN
    RAISE EXCEPTION 'post-apply failed: a stranger has a board';
  END IF;
  r := public.fn_academy_study_group_join(gen_random_uuid(), 'not a code') ->> 'error';
  IF r IS DISTINCT FROM 'not_found' THEN
    RAISE EXCEPTION 'post-apply failed: malformed code returned %', r;
  END IF;
  IF EXISTS (SELECT 1 FROM public.academy_study_group_join_attempts) THEN
    RAISE EXCEPTION 'post-apply failed: a malformed code was recorded as an attempt';
  END IF;
END $$;

COMMIT;

-- ROLLBACK (copy-paste, outside the hourly and nightly DDL windows):
-- BEGIN;
-- DROP FUNCTION IF EXISTS public.fn_academy_study_group_board(uuid);
-- DROP FUNCTION IF EXISTS public.fn_academy_study_group_leave(uuid, uuid);
-- DROP FUNCTION IF EXISTS public.fn_academy_study_group_join(uuid, text);
-- DROP FUNCTION IF EXISTS public.fn_academy_study_group_create(uuid, text, integer);
-- DROP TABLE IF EXISTS public.academy_study_group_members;
-- DROP TABLE IF EXISTS public.academy_study_group_join_attempts;
-- DROP TABLE IF EXISTS public.academy_study_groups;
-- DROP FUNCTION IF EXISTS public.fn_academy_is_study_group_member(uuid);
-- COMMIT;
