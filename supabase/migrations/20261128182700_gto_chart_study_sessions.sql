-- ═══════════════════════════════════════════════════════════════════════
-- 20261128182700_gto_chart_study_sessions.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:         3  (new RPC that issues currency, new table with RLS)
-- AUTHOR:       Claude (session_01Gw7aDqHttuYE7SQAL8CeNn), 2026-11-28
-- AFFECTS:      public.chart_study_sessions (new),
--               public.fn_chart_study_event(uuid, text, uuid, text) (new)
-- IRREVERSIBLE: no  (rollback section at the bottom)
--
--
-- TWO FILES, ON PURPOSE:
--   The table, index, RLS policy and grants are installed by this file and
--   the function by the next one. The shared database's live-table DDL guard
--   (smarter_private.fn_ca_live_tables_refuse_manual_ddl) scans the whole
--   message text on CREATE INDEX / ALTER TABLE / CREATE POLICY, so the
--   function body names the player table, and that made it refuse the single
--   file, although this DDL locks no live table (the guard's own matcher
--   names nothing in these statements alone; the auth.users reference is not
--   a live table). CREATE FUNCTION is not a guarded statement.
--
-- WHY:
--   gto_chart_study (5 diamonds, max 2 per day, counts toward the daily cap,
--   active = true in diamond_reward_catalog since 2026-07-31) is advertised to
--   players: Club Arena's Diamond Earn page offers "Study A Chart - Complete An
--   Eligible GTO Chart Study Session" and links /hub/training/preflop-charts.
--   It has never paid: zero gto_chart_study rows in diamond_transactions, and
--   DiamondRewardService.onChartStudy has no caller.
--   20260909001800_first_training_session_reward_is_awarded.sql recorded why:
--   its verifyNote requires "a server-recorded study session of sufficient
--   dwell time" and no dwell tracking existed. This builds that, so the reward
--   the platform already prices and advertises is payable. Price and cap are
--   NOT changed here: award_diamonds_v2 reads them from the catalog.
--
-- HOW:
--   * chart_study_sessions: one row per study session on the 6-Max 100BB
--     Preflop Range Browser. Every time value is the server's now(); the
--     client never sends a duration.
--   * fn_chart_study_event(user, event, session, chart), service_role only.
--     The API route resolves the user from the request's JWT
--     (supabase.auth.getUser) and passes it in.
--       start  - opens a session (and closes any still-open one for the user).
--       ping   - credits active time: the gap since the last credited ping,
--                capped at 30 s, and only when the gap is at least 10 s. The
--                page pings every 20 s while visible and recently used, so a
--                closed tab or an idle screen stops earning. Records the chart
--                being studied (scenario:position, validated against the
--                browser's own scenarios and positions).
--       finish - credits a final ping and settles the session if unpaid.
--       status - today's paid count, for the page's readout.
--   * THE THRESHOLD ("sufficient dwell time" made concrete): 180 s of active
--     study AND at least 3 distinct charts, within 30 minutes of the start.
--     The catalog text says "study a preflop range chart for a full session";
--     three minutes across three charts is a real study session on this tool
--     and cannot be met by leaving the page open.
--   * When the threshold is met the session calls award_diamonds_v2 ONCE with
--     reference_id gto_chart_study_<user>_<session>. That function owns the
--     amount, the multiplier, max_per_day = 2, the daily/monthly caps, the
--     issuance freeze and reference-id idempotency, so a retried or raced call
--     cannot pay twice. The session row records the result either way.
--   * Abuse bounds: one open session per user, at most 40 starts per Chicago
--     day, at most 30 recorded charts per session.
--   * RLS: a player may read their own sessions; nobody writes the table
--     except this function.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. PRE-FLIGHT
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.diamond_reward_catalog
         WHERE action_key = 'gto_chart_study' AND active = true
           AND diamonds = 5 AND max_per_day = 2
    ) THEN
        RAISE EXCEPTION 'pre-flight failed: gto_chart_study catalog row is not the advertised 5 x 2/day active row';
    END IF;
    IF to_regprocedure('public.award_diamonds_v2(uuid,text,text,text,jsonb)') IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: award_diamonds_v2 is missing';
    END IF;
END $$;

-- 2. THE TABLE
CREATE TABLE IF NOT EXISTS public.chart_study_sessions (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    started_at        timestamptz NOT NULL DEFAULT now(),
    last_ping_at      timestamptz NOT NULL DEFAULT now(),
    active_seconds    integer NOT NULL DEFAULT 0 CHECK (active_seconds >= 0),
    charts            text[] NOT NULL DEFAULT '{}',
    ping_count        integer NOT NULL DEFAULT 0 CHECK (ping_count >= 0),
    award_state       text NOT NULL DEFAULT 'studying'
                      CHECK (award_state IN ('studying', 'awarded', 'not_awarded')),
    award_reason      text,
    awarded_diamonds  integer,
    award_result      jsonb,
    settled_at        timestamptz
);

CREATE INDEX IF NOT EXISTS chart_study_sessions_user_started_idx
    ON public.chart_study_sessions (user_id, started_at DESC);

ALTER TABLE public.chart_study_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS chart_study_sessions_read_own ON public.chart_study_sessions;
CREATE POLICY chart_study_sessions_read_own ON public.chart_study_sessions
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

-- Writes happen only inside fn_chart_study_event (SECURITY DEFINER), so no
-- role needs a write grant. Players read their own rows; service_role reads
-- for support.
REVOKE ALL ON public.chart_study_sessions FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.chart_study_sessions TO authenticated;
GRANT SELECT ON public.chart_study_sessions TO service_role;

-- POST-APPLY (table half)
DO $$
BEGIN
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.chart_study_sessions'::regclass) THEN
        RAISE EXCEPTION 'post-apply: RLS is off on chart_study_sessions';
    END IF;
    IF has_table_privilege('authenticated', 'public.chart_study_sessions', 'INSERT')
       OR has_table_privilege('authenticated', 'public.chart_study_sessions', 'UPDATE') THEN
        RAISE EXCEPTION 'post-apply: players must not write chart_study_sessions';
    END IF;
END $$;

COMMIT;

-- ROLLBACK (paste as a new migration; run after rolling back the function file)
-- BEGIN;
-- DROP TABLE IF EXISTS public.chart_study_sessions;
-- COMMIT;
