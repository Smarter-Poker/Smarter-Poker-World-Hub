-- ═══════════════════════════════════════════════════════════════════════
-- magazine_story_consents (file name carries the installed version)
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2                              (additive: new table, RLS, column grants, trigger)
-- AUTHOR:      Claude (magazine rooms and player stories, 2026-12-22)
-- AFFECTS:     tables: magazine_story_consents (new)   rls: own rows only
--              triggers: magazine_story_consents_stamp (BEFORE UPDATE)
-- IRREVERSIBLE: no
--
-- WHY:
--   Dan approved (2026-12-22) a monthly Club Champion story and a Hand Of The
--   Month player story that print only with that player's permission. There
--   was no consent record anywhere. This table is that record: one row per
--   issue period, story kind and player, holding the exact facts the player
--   is asked about. The compiler prints a player story only when its row says
--   granted; any other state leaves the story out and names nobody.
--
-- HOW (high level):
--   - CREATE TABLE magazine_story_consents, unique (issue_period, story_kind,
--     user_id). story_facts is the snapshot the player sees and agrees to.
--   - RLS on. A signed-in player SELECTs only rows where user_id = auth.uid()
--     and may UPDATE only the status column of those rows, only to granted,
--     declined or withdrawn (column-level grant + WITH CHECK). Nothing else
--     reaches a browser: no INSERT or DELETE for any browser role.
--   - A BEFORE UPDATE trigger stamps answered_at and refuses any change to the
--     row's identity or facts from a non-service caller, so the column grant
--     is not the only wall.
--   - The service role creates request rows (only after Dan approves) and
--     reads granted rows when the issue compiles.
--
-- See .agent/workflows/migration-safety.md for the full protocol.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL lock_timeout = '3s';

-- ─── 1. PRE-FLIGHT ASSERTIONS ─────────────────────────────────────────
DO $pre$
BEGIN
    IF to_regclass('public.magazine_story_consents') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: public.magazine_story_consents already exists';
    END IF;
    IF to_regprocedure('public.fn_magazine_story_consents_stamp()') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: fn_magazine_story_consents_stamp already exists';
    END IF;
END $pre$;

-- ─── 2. THE ACTUAL CHANGES ────────────────────────────────────────────
CREATE TABLE public.magazine_story_consents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    issue_period text NOT NULL CHECK (issue_period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
    story_kind text NOT NULL CHECK (story_kind IN ('club_champion', 'hand_of_month')),
    user_id uuid NOT NULL,
    status text NOT NULL DEFAULT 'requested'
        CHECK (status IN ('requested', 'granted', 'declined', 'withdrawn')),
    screen_name text NOT NULL CHECK (length(screen_name) BETWEEN 1 AND 60),
    story_facts jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(story_facts) = 'object'),
    hand_token text CHECK (hand_token IS NULL OR hand_token ~ '^[A-Za-z0-9]{6,16}$'),
    tournament_id uuid,
    requested_by uuid,
    requested_at timestamptz NOT NULL DEFAULT now(),
    answered_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT magazine_story_consents_once UNIQUE (issue_period, story_kind, user_id)
);
COMMENT ON TABLE public.magazine_story_consents IS
    'Player permission for a magazine player story (Dan, 2026-12-22). A story prints only when status = granted. Players read and answer only their own rows.';
CREATE INDEX magazine_story_consents_user_idx
    ON public.magazine_story_consents (user_id, requested_at DESC);
CREATE INDEX magazine_story_consents_granted_idx
    ON public.magazine_story_consents (issue_period, story_kind)
    WHERE status = 'granted';

ALTER TABLE public.magazine_story_consents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.magazine_story_consents FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.magazine_story_consents TO service_role;
GRANT SELECT ON TABLE public.magazine_story_consents TO authenticated;
GRANT UPDATE (status) ON TABLE public.magazine_story_consents TO authenticated;

CREATE POLICY magazine_story_consents_own_read
    ON public.magazine_story_consents FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));
CREATE POLICY magazine_story_consents_own_answer
    ON public.magazine_story_consents FOR UPDATE TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()) AND status IN ('granted', 'declined', 'withdrawn'));

CREATE FUNCTION public.fn_magazine_story_consents_stamp()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $fn$
BEGIN
    IF current_user NOT IN ('service_role', 'postgres', 'supabase_admin') THEN
        IF NEW.id IS DISTINCT FROM OLD.id
           OR NEW.issue_period IS DISTINCT FROM OLD.issue_period
           OR NEW.story_kind IS DISTINCT FROM OLD.story_kind
           OR NEW.user_id IS DISTINCT FROM OLD.user_id
           OR NEW.screen_name IS DISTINCT FROM OLD.screen_name
           OR NEW.story_facts IS DISTINCT FROM OLD.story_facts
           OR NEW.hand_token IS DISTINCT FROM OLD.hand_token
           OR NEW.tournament_id IS DISTINCT FROM OLD.tournament_id
           OR NEW.requested_at IS DISTINCT FROM OLD.requested_at THEN
            RAISE EXCEPTION 'a player answers only the status of their own story request'
                USING ERRCODE = '42501';
        END IF;
        IF NEW.status = 'requested' THEN
            RAISE EXCEPTION 'a player cannot reset a story request' USING ERRCODE = '42501';
        END IF;
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status <> 'requested' THEN
        NEW.answered_at := now();
    END IF;
    NEW.updated_at := now();
    RETURN NEW;
END
$fn$;
REVOKE ALL ON FUNCTION public.fn_magazine_story_consents_stamp() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER magazine_story_consents_stamp
    BEFORE UPDATE ON public.magazine_story_consents
    FOR EACH ROW EXECUTE FUNCTION public.fn_magazine_story_consents_stamp();

-- ─── 3. POST-APPLY ASSERTIONS ─────────────────────────────────────────
DO $post$
BEGIN
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.magazine_story_consents'::regclass) THEN
        RAISE EXCEPTION 'post-apply failed: RLS is off on magazine_story_consents';
    END IF;
    IF has_table_privilege('anon', 'public.magazine_story_consents', 'SELECT')
       OR has_table_privilege('authenticated', 'public.magazine_story_consents', 'INSERT')
       OR has_table_privilege('authenticated', 'public.magazine_story_consents', 'DELETE')
       OR has_column_privilege('authenticated', 'public.magazine_story_consents', 'user_id', 'UPDATE')
       OR has_column_privilege('authenticated', 'public.magazine_story_consents', 'story_facts', 'UPDATE')
       OR NOT has_column_privilege('authenticated', 'public.magazine_story_consents', 'status', 'UPDATE')
       OR NOT has_table_privilege('service_role', 'public.magazine_story_consents', 'INSERT') THEN
        RAISE EXCEPTION 'post-apply failed: magazine_story_consents access is wrong';
    END IF;
    IF (SELECT count(*) FROM pg_policy WHERE polrelid = 'public.magazine_story_consents'::regclass) <> 2 THEN
        RAISE EXCEPTION 'post-apply failed: expected exactly two player policies';
    END IF;
END $post$;

NOTIFY pgrst, 'reload schema';

COMMIT;
