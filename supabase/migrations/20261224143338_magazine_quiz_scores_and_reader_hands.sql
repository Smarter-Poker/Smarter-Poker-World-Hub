-- ═══════════════════════════════════════════════════════════════════════
-- magazine_quiz_scores and magazine_reader_hands (file name carries the installed version)
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2                              (additive: two new tables, RLS, grants, two triggers)
-- AUTHOR:      Claude (magazine quiz board and reader hands, 2026-12-23)
-- AFFECTS:     tables: magazine_quiz_scores (new), magazine_reader_hands (new)
--              rls: own rows only for players; writes by the service role only
--              triggers: magazine_reader_hands_guard (BEFORE INSERT OR UPDATE)
-- IRREVERSIBLE: no
--
-- WHY:
--   Dan approved (2026-12-23) two magazine features.
--   1. The Smarter.Poker Test (pp. 34-35) forgot every answer when the reader
--      left: picks lived only in React state and nothing was stored. Signed-in
--      players now keep one score per issue (first attempt counts) and the
--      month's top 10 is shown. The score is computed on the server from the
--      issue's own answer key; a browser never writes a score.
--   2. Players may send in a hand for the magazine, with a required permission
--      box. Admins approve or decline in Magazine Studio and may pick one
--      approved hand per month into the issue. Nothing prints without that.
--   No reward of any kind is attached to either feature.
--
-- HOW (high level):
--   - magazine_quiz_scores: unique (issue_id, user_id). RLS on; a player reads
--     only their own row. Browsers have no INSERT/UPDATE/DELETE. The service
--     role may SELECT and INSERT only (no UPDATE: the first attempt is final).
--   - magazine_reader_hands: CHECK permission_to_print = true; a hand needs
--     words or a replay token; one picked hand per issue month (partial unique
--     index); status and picked_for_period agree. RLS on; a player reads only
--     their own rows; browsers have no write grant. The service role writes.
--   - magazine_reader_hands_guard: on INSERT forces status 'submitted' with no
--     review fields and refuses a 4th submission in the same month (advisory
--     lock per player and month, so two racing sends cannot both pass); on
--     UPDATE refuses any change to the player's words, identity or permission.
--
-- See .agent/workflows/migration-safety.md for the full protocol.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';

-- ─── 1. PRE-FLIGHT ASSERTIONS ─────────────────────────────────────────
DO $pre$
BEGIN
    IF to_regclass('public.magazine_quiz_scores') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: public.magazine_quiz_scores already exists';
    END IF;
    IF to_regclass('public.magazine_reader_hands') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: public.magazine_reader_hands already exists';
    END IF;
    IF to_regclass('public.magazine_issues') IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: public.magazine_issues is missing';
    END IF;
    IF to_regprocedure('public.fn_magazine_reader_hands_guard()') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: fn_magazine_reader_hands_guard already exists';
    END IF;
END $pre$;

-- ─── 2. THE ACTUAL CHANGES ────────────────────────────────────────────
CREATE TABLE public.magazine_quiz_scores (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    issue_id uuid NOT NULL REFERENCES public.magazine_issues(id) ON DELETE CASCADE,
    issue_period text NOT NULL CHECK (issue_period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    answers jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(answers) = 'object'),
    question_count smallint NOT NULL CHECK (question_count BETWEEN 1 AND 20),
    correct_count smallint NOT NULL CHECK (correct_count >= 0 AND correct_count <= question_count),
    submitted_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT magazine_quiz_scores_once UNIQUE (issue_id, user_id)
);
COMMENT ON TABLE public.magazine_quiz_scores IS
    'The Smarter.Poker Test, one row per player per issue, first attempt only (Dan, 2026-12-23). Scored by the server from the issue''s answer key. No reward.';
CREATE INDEX magazine_quiz_scores_board_idx
    ON public.magazine_quiz_scores (issue_id, correct_count DESC, submitted_at ASC);
CREATE INDEX magazine_quiz_scores_user_idx
    ON public.magazine_quiz_scores (user_id);

ALTER TABLE public.magazine_quiz_scores ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.magazine_quiz_scores FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.magazine_quiz_scores TO service_role;
GRANT SELECT ON TABLE public.magazine_quiz_scores TO authenticated;
CREATE POLICY magazine_quiz_scores_own_read
    ON public.magazine_quiz_scores FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

CREATE TABLE public.magazine_reader_hands (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    submitted_month text NOT NULL CHECK (submitted_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
    screen_name text NOT NULL CHECK (length(screen_name) BETWEEN 1 AND 60),
    game text NOT NULL CHECK (game IN ('nlh', 'plo4', 'plo5', 'plo6', 'mixed', 'other')),
    stakes text NOT NULL CHECK (length(stakes) BETWEEN 1 AND 40),
    hand_text text CHECK (hand_text IS NULL OR length(hand_text) BETWEEN 20 AND 600),
    replay_token text CHECK (replay_token IS NULL OR replay_token ~ '^[A-Za-z0-9]{6,16}$'),
    permission_to_print boolean NOT NULL CHECK (permission_to_print = true),
    permission_text text NOT NULL CHECK (length(permission_text) BETWEEN 20 AND 300),
    status text NOT NULL DEFAULT 'submitted'
        CHECK (status IN ('submitted', 'approved', 'declined', 'picked')),
    picked_for_period text CHECK (picked_for_period IS NULL OR picked_for_period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
    reviewed_by uuid,
    reviewed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT magazine_reader_hands_has_hand CHECK (hand_text IS NOT NULL OR replay_token IS NOT NULL),
    CONSTRAINT magazine_reader_hands_pick_agrees CHECK ((status = 'picked') = (picked_for_period IS NOT NULL))
);
COMMENT ON TABLE public.magazine_reader_hands IS
    'Hands players send in for Smarter.Poker Magazine, each with the player''s permission to print (Dan, 2026-12-23). Prints only after an admin approves and picks it; one picked hand per issue month.';
CREATE UNIQUE INDEX magazine_reader_hands_one_pick_per_month
    ON public.magazine_reader_hands (picked_for_period)
    WHERE status = 'picked';
CREATE INDEX magazine_reader_hands_user_month_idx
    ON public.magazine_reader_hands (user_id, submitted_month);
CREATE INDEX magazine_reader_hands_review_idx
    ON public.magazine_reader_hands (created_at DESC);

ALTER TABLE public.magazine_reader_hands ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.magazine_reader_hands FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.magazine_reader_hands TO service_role;
GRANT SELECT ON TABLE public.magazine_reader_hands TO authenticated;
CREATE POLICY magazine_reader_hands_own_read
    ON public.magazine_reader_hands FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

CREATE FUNCTION public.fn_magazine_reader_hands_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $fn$
DECLARE
    v_count integer;
BEGIN
    IF TG_OP = 'INSERT' THEN
        NEW.status := 'submitted';
        NEW.picked_for_period := NULL;
        NEW.reviewed_by := NULL;
        NEW.reviewed_at := NULL;
        PERFORM pg_advisory_xact_lock(hashtextextended('magazine_reader_hands:' || NEW.user_id::text || ':' || NEW.submitted_month, 0));
        SELECT count(*) INTO v_count
          FROM public.magazine_reader_hands
         WHERE user_id = NEW.user_id AND submitted_month = NEW.submitted_month;
        IF v_count >= 3 THEN
            RAISE EXCEPTION 'reader hand limit: 3 hands a month' USING ERRCODE = '23514';
        END IF;
        RETURN NEW;
    END IF;
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.submitted_month IS DISTINCT FROM OLD.submitted_month
       OR NEW.screen_name IS DISTINCT FROM OLD.screen_name
       OR NEW.game IS DISTINCT FROM OLD.game
       OR NEW.stakes IS DISTINCT FROM OLD.stakes
       OR NEW.hand_text IS DISTINCT FROM OLD.hand_text
       OR NEW.replay_token IS DISTINCT FROM OLD.replay_token
       OR NEW.permission_to_print IS DISTINCT FROM OLD.permission_to_print
       OR NEW.permission_text IS DISTINCT FROM OLD.permission_text
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'a review changes only the status of a reader hand' USING ERRCODE = '42501';
    END IF;
    IF NEW.status = 'picked' AND OLD.status NOT IN ('approved', 'picked') THEN
        RAISE EXCEPTION 'a reader hand is picked only after it is approved' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$fn$;
REVOKE ALL ON FUNCTION public.fn_magazine_reader_hands_guard() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER magazine_reader_hands_guard
    BEFORE INSERT OR UPDATE ON public.magazine_reader_hands
    FOR EACH ROW EXECUTE FUNCTION public.fn_magazine_reader_hands_guard();

-- ─── 3. POST-APPLY ASSERTIONS ─────────────────────────────────────────
DO $post$
BEGIN
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.magazine_quiz_scores'::regclass)
       OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.magazine_reader_hands'::regclass) THEN
        RAISE EXCEPTION 'post-apply failed: RLS is off';
    END IF;
    IF has_table_privilege('anon', 'public.magazine_quiz_scores', 'SELECT')
       OR has_table_privilege('authenticated', 'public.magazine_quiz_scores', 'INSERT')
       OR has_table_privilege('authenticated', 'public.magazine_quiz_scores', 'UPDATE')
       OR has_table_privilege('authenticated', 'public.magazine_quiz_scores', 'DELETE')
       OR has_table_privilege('service_role', 'public.magazine_quiz_scores', 'UPDATE')
       OR NOT has_table_privilege('service_role', 'public.magazine_quiz_scores', 'INSERT') THEN
        RAISE EXCEPTION 'post-apply failed: magazine_quiz_scores access is wrong';
    END IF;
    IF has_table_privilege('anon', 'public.magazine_reader_hands', 'SELECT')
       OR has_table_privilege('authenticated', 'public.magazine_reader_hands', 'INSERT')
       OR has_table_privilege('authenticated', 'public.magazine_reader_hands', 'UPDATE')
       OR has_table_privilege('authenticated', 'public.magazine_reader_hands', 'DELETE')
       OR NOT has_table_privilege('service_role', 'public.magazine_reader_hands', 'INSERT') THEN
        RAISE EXCEPTION 'post-apply failed: magazine_reader_hands access is wrong';
    END IF;
    IF (SELECT count(*) FROM pg_policy WHERE polrelid = 'public.magazine_quiz_scores'::regclass) <> 1
       OR (SELECT count(*) FROM pg_policy WHERE polrelid = 'public.magazine_reader_hands'::regclass) <> 1 THEN
        RAISE EXCEPTION 'post-apply failed: expected exactly one read policy per table';
    END IF;
END $post$;

NOTIFY pgrst, 'reload schema';

COMMIT;
