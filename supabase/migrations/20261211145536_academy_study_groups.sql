-- ═══════════════════════════════════════════════════════════════════════
-- 20261211145536_academy_study_groups.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2 (additive: two new tables, four new functions)
-- AUTHOR:      Claude (swarm lane 5, Poker Academy community)
-- AFFECTS:     public.academy_study_groups, public.academy_study_group_members,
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
--   - RLS: an authenticated user can read only the groups they belong to and
--     only the member rows of those groups. No client write policy exists;
--     the functions are executable by service_role only.
--   - The board returns only a display name (alias, display name or
--     username, never the full name) and avatar for each member, plus
--     lessons finished, Course 1 lessons finished and the current streak.
--   - No foreign key onto a hot table: member/owner ids are plain uuids and
--     the only foreign key is members -> groups (both new and cold).
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
  IF to_regclass('public.academy_study_groups') IS NOT NULL THEN
    RAISE EXCEPTION 'pre-flight failed: public.academy_study_groups already exists';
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

CREATE INDEX academy_study_group_members_user_idx ON public.academy_study_group_members (user_id);
CREATE INDEX academy_study_groups_owner_created_idx ON public.academy_study_groups (owner_id, created_at DESC);

ALTER TABLE public.academy_study_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academy_study_group_members ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.academy_study_groups FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.academy_study_group_members FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.academy_study_groups TO authenticated;
GRANT SELECT ON TABLE public.academy_study_group_members TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.academy_study_groups TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.academy_study_group_members TO service_role;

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
  SELECT * INTO v_group FROM public.academy_study_groups WHERE invite_code = v_code FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'not_found'); END IF;
  IF EXISTS (SELECT 1 FROM public.academy_study_group_members WHERE group_id = v_group.id AND user_id = p_user) THEN
    RETURN jsonb_build_object('ok', true, 'group_id', v_group.id, 'already_member', true);
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('academy_study_group:' || p_user::text, 0));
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
-- belongs to are returned; nothing beyond display name and avatar is exposed.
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
          'name', coalesce(nullif(btrim(p.alias), ''), nullif(btrim(p.display_name), ''), nullif(btrim(p.username), ''), 'Player'),
          'avatar_url', p.avatar_url,
          'lessons_done', coalesce(lp.done, 0),
          'course1_done', coalesce(lp.course1, 0),
          'streak_days', CASE WHEN e.last_activity_date >= current_date - 1 THEN coalesce(e.streak_days, 0) ELSE 0 END,
          'joined_at', m.joined_at
        ) ORDER BY coalesce(lp.done, 0) DESC, m.joined_at), '[]'::jsonb)
        FROM public.academy_study_group_members m
        LEFT JOIN public.profiles p ON p.id = m.user_id
        LEFT JOIN public.academy_enrollments e ON e.user_id = m.user_id
        LEFT JOIN LATERAL (
          SELECT count(*) FILTER (WHERE x.status = 'completed') AS done,
                 count(*) FILTER (WHERE x.status = 'completed' AND x.lesson_id LIKE 'lesson-1-%') AS course1
          FROM public.academy_lesson_progress x WHERE x.user_id = m.user_id
        ) lp ON true
        WHERE m.group_id = sg.id
      )
    ) AS g
    FROM public.academy_study_groups sg
    WHERE EXISTS (SELECT 1 FROM public.academy_study_group_members me WHERE me.group_id = sg.id AND me.user_id = p_user)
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
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.academy_study_groups'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.academy_study_group_members'::regclass) THEN
    RAISE EXCEPTION 'post-apply failed: RLS not enabled on academy study group tables';
  END IF;
  IF (SELECT count(*) FROM pg_policies WHERE schemaname = 'public'
       AND policyname IN ('academy_study_groups_member_read', 'academy_study_group_members_member_read')) <> 2 THEN
    RAISE EXCEPTION 'post-apply failed: member read policies missing';
  END IF;
  IF has_function_privilege('authenticated', 'public.fn_academy_study_group_join(uuid, text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'post-apply failed: join must not be callable by authenticated';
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
-- DROP TABLE IF EXISTS public.academy_study_groups;
-- DROP FUNCTION IF EXISTS public.fn_academy_is_study_group_member(uuid);
-- COMMIT;
