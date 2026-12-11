-- ═══════════════════════════════════════════════════════════════════════
-- 20261211142646_academy_page_questions.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2
-- AUTHOR:      Claude (Poker Academy lane 2, 2026-12-11)
-- AFFECTS:     new table public.academy_page_questions (+ RLS, grants, index)
-- IRREVERSIBLE: no
--
-- WHY:
--   The owner wants to see what confuses learners. "Ask About This Page" on
--   every reader teaching page sends the learner's question to
--   /api/training/academy/tutor; until now nothing recorded it. This table
--   keeps those questions, with NO personal data: lesson id, reader page
--   index, the question text (emails, phone numbers and links removed by
--   src/lib/academy/pageQuestionLog.server.mjs, cut to 160 characters),
--   whether the tutor found an answer, the kind of answer and the time.
--   No user id, email, IP or session is stored, so the rows cannot be tied
--   to a person. The admin report (/admin/academy-analytics, Top Questions
--   By Page) reads it with the service role.
--
-- HOW (high level):
--   - New table, nothing else touched: no foreign keys (lesson ids are
--     content ids, not rows), no hot-table locks.
--   - RLS on with no policies; anon and authenticated get nothing; only
--     service_role may insert and read.
--   - One index on created_at for the report's period read.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- 1. PRE-FLIGHT
DO $pre$
BEGIN
  IF to_regclass('public.academy_page_questions') IS NOT NULL THEN
    RAISE EXCEPTION 'pre-flight failed: public.academy_page_questions already exists';
  END IF;
END $pre$;

-- 2. THE CHANGE
CREATE TABLE public.academy_page_questions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  lesson_id text NOT NULL CHECK (char_length(lesson_id) BETWEEN 1 AND 40),
  page_index smallint NOT NULL CHECK (page_index BETWEEN 0 AND 200),
  question text NOT NULL CHECK (char_length(question) BETWEEN 1 AND 200),
  answered boolean NOT NULL,
  answer_kind text NOT NULL CHECK (answer_kind IN ('specific', 'page', 'lesson_summary', 'none')),
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.academy_page_questions IS
  'Poker Academy "Ask About This Page" questions for the admin Top Questions By Page report. No personal data: no user id, email or IP; question text is scrubbed of emails, phone numbers and links and cut to 160 characters (pageQuestionLog.server.mjs).';

CREATE INDEX academy_page_questions_created_at_idx
  ON public.academy_page_questions (created_at DESC);

ALTER TABLE public.academy_page_questions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.academy_page_questions FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.academy_page_questions TO service_role;

-- 3. POST-APPLY ASSERTIONS
DO $post$
BEGIN
  IF to_regclass('public.academy_page_questions') IS NULL THEN
    RAISE EXCEPTION 'post-apply assertion failed: table missing';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.academy_page_questions'::regclass) THEN
    RAISE EXCEPTION 'post-apply assertion failed: RLS is not enabled';
  END IF;
  IF has_table_privilege('anon', 'public.academy_page_questions', 'SELECT')
     OR has_table_privilege('authenticated', 'public.academy_page_questions', 'SELECT')
     OR has_table_privilege('anon', 'public.academy_page_questions', 'INSERT') THEN
    RAISE EXCEPTION 'post-apply assertion failed: anon/authenticated can reach the table';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'academy_page_questions'
      AND column_name IN ('user_id', 'email', 'ip', 'ip_address', 'session_id')
  ) THEN
    RAISE EXCEPTION 'post-apply assertion failed: a personal-data column exists';
  END IF;
END $post$;

COMMIT;

-- ═══════════════════════════════════════════════════════════════════════
-- ROLLBACK
-- BEGIN; DROP TABLE IF EXISTS public.academy_page_questions; COMMIT;
-- ═══════════════════════════════════════════════════════════════════════
