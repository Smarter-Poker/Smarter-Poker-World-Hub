-- ═══════════════════════════════════════════════════════════════════════
-- magazine_sponsor_placements (file name carries the installed version)
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2                              (additive: new table, RLS, trigger, one RPC)
-- AUTHOR:      Claude (magazine sponsor pages, 2026-12-22)
-- AFFECTS:     tables: magazine_sponsor_placements (new)   rls: on, no browser policy
--              triggers: magazine_sponsor_placements_stamp (BEFORE UPDATE)
--              functions: fn_magazine_sponsor_click(uuid) (service role only)
-- IRREVERSIBLE: no
--
-- WHY:
--   Dan approved (2026-12-22) selling three pages of the monthly magazine:
--   the inside front cover (p. 2), the inside back cover (p. 47) and the back
--   cover (p. 48). Until a page is sold it prints our own house ad. There was
--   no record of a sold page anywhere. This table is that record: one row per
--   issue period and slot (while not withdrawn). The compiler prints a sponsor
--   page only when its row is approved; drafts and withdrawn rows never print.
--
-- HOW (high level):
--   - CREATE TABLE magazine_sponsor_placements with checks on every field the
--     page prints: https-only target link, length limits, art that is https or
--     a /images/ path. An approved row must name who approved it and when.
--   - One live placement per issue and slot: a partial unique index on
--     (issue_period, slot) WHERE status <> 'withdrawn'.
--   - RLS on with no policy, and no grant to anon or authenticated: only the
--     service role (the server) reads or writes it.
--   - A BEFORE UPDATE trigger keeps updated_at, except when only the click
--     count moved.
--   - fn_magazine_sponsor_click(uuid): adds one click to an APPROVED row and
--     returns its target_url, or nothing. Execute granted to service_role only.
--     It backs the tracked redirect /go/s/<id>.
--
-- See .agent/workflows/migration-safety.md for the full protocol.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL lock_timeout = '3s';

-- ─── 1. PRE-FLIGHT ASSERTIONS ─────────────────────────────────────────
DO $pre$
BEGIN
    IF to_regclass('public.magazine_sponsor_placements') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: public.magazine_sponsor_placements already exists';
    END IF;
    IF to_regprocedure('public.fn_magazine_sponsor_click(uuid)') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: fn_magazine_sponsor_click already exists';
    END IF;
    IF to_regprocedure('public.fn_magazine_sponsor_placements_stamp()') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: fn_magazine_sponsor_placements_stamp already exists';
    END IF;
END $pre$;

-- ─── 2. THE ACTUAL CHANGES ────────────────────────────────────────────
CREATE TABLE public.magazine_sponsor_placements (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    issue_period text NOT NULL CHECK (issue_period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
    slot text NOT NULL CHECK (slot IN ('inside_front', 'inside_back', 'back_cover')),
    sponsor_name text NOT NULL CHECK (char_length(sponsor_name) BETWEEN 2 AND 80),
    headline text NOT NULL CHECK (char_length(headline) BETWEEN 4 AND 120),
    body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 600),
    cta_label text NOT NULL DEFAULT 'Learn More' CHECK (char_length(cta_label) BETWEEN 1 AND 40),
    target_url text NOT NULL CHECK (
        target_url ~ '^https://[^/[:space:]]+'
        AND target_url !~ '[[:space:][:cntrl:]\\]'
        AND char_length(target_url) <= 500
    ),
    art_url text CHECK (
        art_url IS NULL
        OR (
            (art_url ~ '^https://[^/[:space:]]+' OR art_url ~ '^/images/')
            AND art_url !~ '[[:space:][:cntrl:]\\]'
            AND position('..' IN art_url) = 0
            AND char_length(art_url) <= 500
        )
    ),
    status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'withdrawn')),
    clicks integer NOT NULL DEFAULT 0 CHECK (clicks >= 0),
    approved_by uuid,
    approved_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT magazine_sponsor_placements_approval_recorded
        CHECK (status <> 'approved' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL))
);
COMMENT ON TABLE public.magazine_sponsor_placements IS
    'Sold magazine pages (Dan, 2026-12-22): inside_front = p. 2, inside_back = p. 47, back_cover = p. 48. Prints only when status = approved; an unsold page prints the house ad. Service role only.';
CREATE UNIQUE INDEX magazine_sponsor_placements_one_live_per_slot
    ON public.magazine_sponsor_placements (issue_period, slot)
    WHERE status <> 'withdrawn';

ALTER TABLE public.magazine_sponsor_placements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.magazine_sponsor_placements FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.magazine_sponsor_placements TO service_role;

CREATE FUNCTION public.fn_magazine_sponsor_placements_stamp()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $fn$
BEGIN
    -- A click only moves the counter; it is not an edit of the placement.
    IF (to_jsonb(NEW) - 'clicks' - 'updated_at') = (to_jsonb(OLD) - 'clicks' - 'updated_at') THEN
        NEW.updated_at := OLD.updated_at;
    ELSE
        NEW.updated_at := now();
    END IF;
    RETURN NEW;
END
$fn$;
REVOKE ALL ON FUNCTION public.fn_magazine_sponsor_placements_stamp() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER magazine_sponsor_placements_stamp
    BEFORE UPDATE ON public.magazine_sponsor_placements
    FOR EACH ROW EXECUTE FUNCTION public.fn_magazine_sponsor_placements_stamp();

CREATE FUNCTION public.fn_magazine_sponsor_click(p_id uuid)
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog
AS $fn$
    UPDATE public.magazine_sponsor_placements
       SET clicks = clicks + 1
     WHERE id = p_id
       AND status = 'approved'
    RETURNING target_url;
$fn$;
COMMENT ON FUNCTION public.fn_magazine_sponsor_click(uuid) IS
    'Tracked sponsor link (/go/s/<id>): +1 click on an approved placement and its https target, or NULL. Service role only.';
REVOKE ALL ON FUNCTION public.fn_magazine_sponsor_click(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_magazine_sponsor_click(uuid) TO service_role;

-- ─── 3. POST-APPLY ASSERTIONS ─────────────────────────────────────────
DO $post$
BEGIN
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.magazine_sponsor_placements'::regclass) THEN
        RAISE EXCEPTION 'post-apply failed: RLS is off on magazine_sponsor_placements';
    END IF;
    IF has_table_privilege('anon', 'public.magazine_sponsor_placements', 'SELECT')
       OR has_table_privilege('anon', 'public.magazine_sponsor_placements', 'INSERT')
       OR has_table_privilege('anon', 'public.magazine_sponsor_placements', 'UPDATE')
       OR has_table_privilege('authenticated', 'public.magazine_sponsor_placements', 'SELECT')
       OR has_table_privilege('authenticated', 'public.magazine_sponsor_placements', 'INSERT')
       OR has_table_privilege('authenticated', 'public.magazine_sponsor_placements', 'UPDATE')
       OR has_table_privilege('authenticated', 'public.magazine_sponsor_placements', 'DELETE')
       OR NOT has_table_privilege('service_role', 'public.magazine_sponsor_placements', 'INSERT') THEN
        RAISE EXCEPTION 'post-apply failed: magazine_sponsor_placements access is wrong';
    END IF;
    IF has_function_privilege('anon', 'public.fn_magazine_sponsor_click(uuid)', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public.fn_magazine_sponsor_click(uuid)', 'EXECUTE')
       OR NOT has_function_privilege('service_role', 'public.fn_magazine_sponsor_click(uuid)', 'EXECUTE') THEN
        RAISE EXCEPTION 'post-apply failed: fn_magazine_sponsor_click execute grants are wrong';
    END IF;
    IF (SELECT count(*) FROM pg_policy WHERE polrelid = 'public.magazine_sponsor_placements'::regclass) <> 0 THEN
        RAISE EXCEPTION 'post-apply failed: magazine_sponsor_placements must have no browser policy';
    END IF;
END $post$;

NOTIFY pgrst, 'reload schema';

COMMIT;
