-- ═══════════════════════════════════════════════════════════════════════
-- 20261225204652_magazine_manifest_edit_clears_pdf.sql
-- (installed 2026-12-25 2:46 PM Chicago; first written Dec 10 as PR #3855)
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2
-- AUTHOR:      Claude (magazine thread)
-- AFFECTS:     trigger on public.magazine_issues
-- IRREVERSIBLE: no (rollback at the foot)
--
-- WHY:
--   The downloadable PDF is cached in pdf_url and rebuilt only when pdf_url
--   is empty. The compiler clears it on recompile, but any other change to
--   manifest_json (a copy edit, a fact correction, a caption fix) left the
--   old PDF in place, so the download kept the uncorrected text. On
--   2026-12-10 thirty copy edits had to be followed by a hand-cleared
--   pdf_url, and a caption fixed afterwards made the PDF stale again.
--
-- HOW (high level):
--   - BEFORE UPDATE trigger: when manifest_json changes and the same
--     statement did not set a new pdf_url, clear pdf_url so the next
--     download rebuilds the PDF from the edited manifest.
--   - The same trigger stamps updated_at on a manifest change.
--
-- PROVEN LIVE: the November inside cover correction on 2026-12-25 cleared
--   pdf_url through this trigger, and the next download rebuilt the PDF.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

CREATE OR REPLACE FUNCTION public.fn_magazine_manifest_edit_clears_pdf()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF NEW.manifest_json IS DISTINCT FROM OLD.manifest_json THEN
        IF NEW.pdf_url IS NOT DISTINCT FROM OLD.pdf_url THEN
            NEW.pdf_url := NULL;
        END IF;
        IF NEW.updated_at IS NOT DISTINCT FROM OLD.updated_at THEN
            NEW.updated_at := now();
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.fn_magazine_manifest_edit_clears_pdf() IS
    'Any edit to a magazine manifest clears the cached PDF link so the download is rebuilt from the edited issue.';

CREATE TRIGGER trg_magazine_manifest_edit_clears_pdf
    BEFORE UPDATE OF manifest_json ON public.magazine_issues
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_magazine_manifest_edit_clears_pdf();

-- Post-apply assertion: the trigger exists and is enabled.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgname = 'trg_magazine_manifest_edit_clears_pdf'
          AND tgrelid = 'public.magazine_issues'::regclass
          AND tgenabled = 'O'
    ) THEN
        RAISE EXCEPTION 'trg_magazine_manifest_edit_clears_pdf is missing after install';
    END IF;
END $$;

COMMIT;

-- ROLLBACK (copy and paste):
--   DROP TRIGGER IF EXISTS trg_magazine_manifest_edit_clears_pdf ON public.magazine_issues;
--   DROP FUNCTION IF EXISTS public.fn_magazine_manifest_edit_clears_pdf();
