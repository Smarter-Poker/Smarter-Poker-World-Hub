-- ═══════════════════════════════════════════════════════════════════════
-- magazine_release_push_claims (file name carries the installed version)
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2                              (additive: one new table, RLS, no browser access)
-- AUTHOR:      Claude (magazine release-day phone alert, 2026-12-23)
-- AFFECTS:     tables: magazine_release_push_claims (new)   rls: on, no policies
-- IRREVERSIBLE: no
--
-- WHY:
--   Dan approved (2026-12-23) building a once-a-month phone alert for the
--   release of a new magazine issue, behind a switch that defaults OFF (he
--   has not approved the first real alert). "At most once per issue" needs a
--   durable record that survives a second publish, a retry or two runs at
--   once. This table is that record: one row per issue period and player,
--   written BEFORE the push row, and only a row this insert actually created
--   may be pushed (src/lib/magazine/magazineReleasePush.mjs).
--
-- HOW (high level):
--   - CREATE TABLE magazine_release_push_claims, primary key
--     (issue_period, user_id), period checked as YYYY-MM.
--   - RLS on with no policies; every browser role revoked. Only the service
--     role (the magazine API's server client) reads and inserts. No update,
--     no delete for anyone but the owner role.
--
-- ROLLBACK (copy-paste, only while the switch is off and nothing was sent):
--   DROP TABLE IF EXISTS public.magazine_release_push_claims;
--
-- See .agent/workflows/migration-safety.md for the full protocol.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL lock_timeout = '3s';

-- ─── 1. PRE-FLIGHT ASSERTIONS ─────────────────────────────────────────
DO $pre$
BEGIN
    IF to_regclass('public.magazine_release_push_claims') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: public.magazine_release_push_claims already exists';
    END IF;
END $pre$;

-- ─── 2. THE ACTUAL CHANGES ────────────────────────────────────────────
CREATE TABLE public.magazine_release_push_claims (
    issue_period text NOT NULL CHECK (issue_period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
    user_id uuid NOT NULL,
    claimed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (issue_period, user_id)
);

COMMENT ON TABLE public.magazine_release_push_claims IS
    'One row per magazine issue and player pushed about its release; written before the push so an issue never pushes twice. The push sits behind MAGAZINE_RELEASE_PUSH (default off).';

ALTER TABLE public.magazine_release_push_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.magazine_release_push_claims FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.magazine_release_push_claims FROM service_role;
GRANT SELECT, INSERT ON TABLE public.magazine_release_push_claims TO service_role;

-- ─── 3. POST-APPLY ASSERTIONS ─────────────────────────────────────────
DO $post$
BEGIN
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.magazine_release_push_claims'::regclass) THEN
        RAISE EXCEPTION 'post-check failed: RLS is off on magazine_release_push_claims';
    END IF;
    IF has_table_privilege('anon', 'public.magazine_release_push_claims', 'SELECT')
       OR has_table_privilege('authenticated', 'public.magazine_release_push_claims', 'SELECT')
       OR has_table_privilege('authenticated', 'public.magazine_release_push_claims', 'INSERT') THEN
        RAISE EXCEPTION 'post-check failed: a browser role can reach magazine_release_push_claims';
    END IF;
    IF NOT has_table_privilege('service_role', 'public.magazine_release_push_claims', 'INSERT')
       OR has_table_privilege('service_role', 'public.magazine_release_push_claims', 'UPDATE')
       OR has_table_privilege('service_role', 'public.magazine_release_push_claims', 'DELETE') THEN
        RAISE EXCEPTION 'post-check failed: service_role grants are not SELECT, INSERT only';
    END IF;
END $post$;

COMMIT;
