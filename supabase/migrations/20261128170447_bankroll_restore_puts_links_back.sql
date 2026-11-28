-- ═══════════════════════════════════════════════════════════════════════
-- 20261128170447_bankroll_restore_puts_links_back.sql
-- INSTALLED on production 2026-11-28 17:04 UTC as version 20261128170447 (supabase_migrations.schema_migrations).
-- Repo SQL equals the installed statements (comments and blank lines aside). Never edit.
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2 (additive: two nullable columns + one CHECK, one new table,
--              RLS, one trigger function, one trigger)
-- AUTHOR:      Claude (Bankroll Manager programme, Wave 6 restore lane, 2026-11-28)
-- AFFECTS:     tables: public.bankroll_receipts (2 new nullable columns, 1 CHECK)
--                      public.staking_session_changes (new)
--              triggers: staking_session_changes_on_entry_delete (on staking_sessions)
--              functions: public.fn_staking_session_record_entry_delete()
-- IRREVERSIBLE: no
--
-- CLIENT CODE THAT DEPENDS ON THIS (ships AFTER this is installed):
--   src/lib/bankroll/bankrollSelectors.ts deleteLedgerEntry
--     -> .from('bankroll_receipts').update({ ...RECEIPT_UNASSIGN,
--          released_from_entry_id, released_at })
--   src/lib/bankroll/receiptGallery.mjs RECEIPT_UNASSIGN (Saved Receipts'
--     deliberate removal) clears both new columns.
--   src/lib/bankroll/restoreLinks.mjs (Recently Deleted -> Restore)
--     reads bankroll_receipts.released_from_entry_id and
--     staking_session_changes, re-links receipts and re-inserts staking_sessions.
--   src/lib/bankroll/bankrollDataIo.mjs exports and Delete All clears
--     staking_session_changes.
--
-- WHY:
--   Recently Deleted (#3323) restores a deleted bankroll_ledger row from
--   bankroll_ledger_changes, but two things that were attached to it cannot
--   come back, because nothing remembers them:
--   (a) receipts. deleteLedgerEntry sends every receipt filed to the entry
--       back to Receipts Waiting (RECEIPT_UNASSIGN clears assigned_id), so
--       no row says which entry a waiting receipt came from;
--   (b) staking links. staking_sessions.ledger_entry_id REFERENCES
--       bankroll_ledger ON DELETE CASCADE, so the link to a deal (and its
--       split) is deleted with the entry and no history is kept.
--   The screen therefore had to say "a restored entry is not linked to a
--   staking deal again, and a receipt stays in Receipts Waiting".
--
-- HOW:
--   (a) bankroll_receipts.released_from_entry_id uuid + released_at
--       timestamptz, both NULL or both set (CHECK). The ledger-delete path
--       sets them while it unassigns; Restore re-links a receipt that is
--       still unassigned with that id and clears them. They are NOT cleared
--       when the player files the receipt elsewhere, on purpose: Restore then
--       sees it was filed elsewhere, leaves it there and says so. No foreign
--       key: the entry is deleted when the column is written.
--   (b) staking_session_changes(id, session_id, arrangement_id,
--       ledger_entry_id, user_id, changed_at, old_row jsonb). An AFTER DELETE
--       row trigger on staking_sessions writes the deleted row ONLY when its
--       ledger entry is gone (the ON DELETE CASCADE from deleting the entry).
--       A deliberate unlink or a deleted deal leaves the entry in place and
--       writes nothing, so Restore never re-links something the player
--       unlinked on purpose. changed_at defaults to now(), the transaction
--       start, so it equals the bankroll_ledger_changes DELETE row the same
--       delete wrote: Restore pairs them exactly on (ledger_entry_id,
--       changed_at), and a re-deleted entry restores only its latest links.
--       user_id comes from the deal; account deletion (user gone) writes
--       nothing, as in fn_bankroll_ledger_record_change.
--   - RLS: SELECT and DELETE own rows (export, Delete Forever, Delete All
--     Bankroll Data). No INSERT/UPDATE for any client role; only the
--     SECURITY DEFINER trigger writes. service_role SELECT only (CHECK 17).
--     Identity sequence private to the owner.
--   - Restore re-inserts staking_sessions through the existing own-deal RLS
--     policy; PK id and UNIQUE(arrangement_id, ledger_entry_id) make a second
--     Restore a no-op (23505), asserted in pre-flight.
--
-- LOCKS: ADD COLUMN (nullable, no default) and ADD CONSTRAINT on
--   bankroll_receipts (small, not a Club Arena hot table); CREATE TRIGGER on
--   staking_sessions (SHARE ROW EXCLUSIVE, brief). lock_timeout 2s: a refused
--   run applied nothing; apply ONCE later.
--
-- DDL WINDOWS: the database refuses DDL from :50 to :03 UTC every hour and
-- during the nightly release freeze (23:45-04:15 America/Chicago,
-- smarter_private.fn_ca_release_freeze_ddl_guard). A refused run applied
-- nothing - apply ONCE when the window is open.
-- See .agent/workflows/migration-safety.md for the full protocol.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '20s';

-- ─── 1. PRE-FLIGHT ASSERTIONS ─────────────────────────────────────────
DO $pre$
BEGIN
  IF to_regclass('public.bankroll_receipts') IS NULL OR to_regclass('public.staking_sessions') IS NULL
     OR to_regclass('public.staking_arrangements') IS NULL OR to_regclass('public.bankroll_ledger') IS NULL
     OR to_regclass('public.bankroll_ledger_changes') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: a bankroll table this migration builds on is missing';
  END IF;
  IF to_regclass('public.staking_session_changes') IS NOT NULL THEN
    RAISE EXCEPTION 'pre-flight failed: public.staking_session_changes already exists (installed already?)';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'bankroll_receipts'
             AND column_name IN ('released_from_entry_id', 'released_at')) THEN
    RAISE EXCEPTION 'pre-flight failed: bankroll_receipts.released_from_entry_id / released_at already exist';
  END IF;
  -- (b) depends on the link being deleted BY CASCADE from the ledger row.
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
     WHERE c.conrelid = 'public.staking_sessions'::regclass AND c.contype = 'f'
       AND c.confrelid = 'public.bankroll_ledger'::regclass AND c.confdeltype = 'c'
  ) THEN
    RAISE EXCEPTION 'pre-flight failed: staking_sessions -> bankroll_ledger is not ON DELETE CASCADE; the trigger reasoning no longer holds';
  END IF;
  -- Restore's idempotency rests on this unique key.
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
     WHERE c.conrelid = 'public.staking_sessions'::regclass AND c.contype = 'u'
       AND (SELECT array_agg(a.attname::text ORDER BY a.attname::text)
              FROM unnest(c.conkey) k JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k)
           = ARRAY['arrangement_id', 'ledger_entry_id']
  ) THEN
    RAISE EXCEPTION 'pre-flight failed: UNIQUE(arrangement_id, ledger_entry_id) on staking_sessions not found';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'staking_arrangements'
                 AND column_name = 'user_id') THEN
    RAISE EXCEPTION 'pre-flight failed: staking_arrangements.user_id not found';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.staking_sessions'::regclass) THEN
    RAISE EXCEPTION 'pre-flight failed: RLS is off on staking_sessions';
  END IF;
END
$pre$;

-- ─── 2. THE CHANGE ────────────────────────────────────────────────────

-- (a) receipts remember the entry whose deletion released them
ALTER TABLE public.bankroll_receipts
  ADD COLUMN released_from_entry_id uuid,
  ADD COLUMN released_at timestamptz;

ALTER TABLE public.bankroll_receipts
  ADD CONSTRAINT bankroll_receipts_release_is_whole
  CHECK ((released_from_entry_id IS NULL) = (released_at IS NULL));

COMMENT ON COLUMN public.bankroll_receipts.released_from_entry_id IS
  'The bankroll_ledger entry this receipt was filed to when that entry was deleted (set by the delete path, which also unassigns it). Restoring the entry re-links the receipt if it is still unassigned, then clears this. Kept when the receipt is filed elsewhere, so Restore can say so. No FK: the entry is gone. 2026-11-28.';
COMMENT ON COLUMN public.bankroll_receipts.released_at IS
  'When released_from_entry_id was set. Both are NULL or both are set. 2026-11-28.';

CREATE INDEX bankroll_receipts_released_from_idx
  ON public.bankroll_receipts (user_id, released_from_entry_id)
  WHERE released_from_entry_id IS NOT NULL;

-- (b) staking links deleted with their ledger entry
CREATE TABLE public.staking_session_changes (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_id      uuid NOT NULL,
  arrangement_id  uuid NOT NULL,
  ledger_entry_id uuid NOT NULL,
  user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  changed_at      timestamptz NOT NULL DEFAULT now(),
  old_row         jsonb NOT NULL
);

COMMENT ON TABLE public.staking_session_changes IS
  'Each staking_sessions row deleted by the ON DELETE CASCADE from deleting its bankroll_ledger entry, written only by trigger. changed_at equals the matching bankroll_ledger_changes DELETE row, so Recently Deleted -> Restore re-links exactly the deal links that entry had. Unlinks and deal deletions are not recorded. 2026-11-28.';

CREATE INDEX staking_session_changes_entry_idx
  ON public.staking_session_changes (user_id, ledger_entry_id, changed_at);

ALTER TABLE public.staking_session_changes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own staking session changes"
  ON public.staking_session_changes
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users can delete own staking session changes"
  ON public.staking_session_changes
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

REVOKE ALL ON TABLE public.staking_session_changes FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, DELETE ON TABLE public.staking_session_changes TO authenticated;
GRANT SELECT ON TABLE public.staking_session_changes TO service_role;
REVOKE ALL ON SEQUENCE public.staking_session_changes_id_seq FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.fn_staking_session_record_entry_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $fn$
DECLARE
  v_user uuid;
BEGIN
  -- Only the cascade from deleting the ledger entry is recorded. An unlink,
  -- or a deleted deal, leaves the entry in place: nothing to restore.
  IF EXISTS (SELECT 1 FROM public.bankroll_ledger l WHERE l.id = OLD.ledger_entry_id) THEN
    RETURN NULL;
  END IF;
  -- The deal's owner. Account deletion removes the user first; a history row
  -- would then break the user_id foreign key and abort the deletion.
  SELECT a.user_id INTO v_user
    FROM public.staking_arrangements a
    JOIN auth.users u ON u.id = a.user_id
   WHERE a.id = OLD.arrangement_id;
  IF v_user IS NULL THEN
    RETURN NULL;
  END IF;
  INSERT INTO public.staking_session_changes (session_id, arrangement_id, ledger_entry_id, user_id, old_row)
  VALUES (OLD.id, OLD.arrangement_id, OLD.ledger_entry_id, v_user, to_jsonb(OLD));
  RETURN NULL;
END
$fn$;

COMMENT ON FUNCTION public.fn_staking_session_record_entry_delete() IS
  'AFTER DELETE trigger on staking_sessions: when the row went with its ledger entry (cascade), keeps it in staking_session_changes so Restore can re-link it. 2026-11-28.';

REVOKE ALL ON FUNCTION public.fn_staking_session_record_entry_delete() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER staking_session_changes_on_entry_delete
  AFTER DELETE ON public.staking_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_staking_session_record_entry_delete();

-- ─── 3. POST-APPLY ASSERTIONS ─────────────────────────────────────────
DO $post$
DECLARE op text;
BEGIN
  IF (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'bankroll_receipts'
      AND column_name IN ('released_from_entry_id', 'released_at') AND is_nullable = 'YES') <> 2 THEN
    RAISE EXCEPTION 'post-apply: bankroll_receipts release columns missing or not nullable';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.bankroll_receipts'::regclass
                 AND conname = 'bankroll_receipts_release_is_whole' AND convalidated) THEN
    RAISE EXCEPTION 'post-apply: bankroll_receipts_release_is_whole missing or not validated';
  END IF;
  IF NOT has_column_privilege('authenticated', 'public.bankroll_receipts', 'released_from_entry_id', 'UPDATE')
     OR NOT has_column_privilege('authenticated', 'public.bankroll_receipts', 'released_at', 'SELECT') THEN
    RAISE EXCEPTION 'post-apply: authenticated cannot read/write the receipt release columns';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.staking_session_changes'::regclass) THEN
    RAISE EXCEPTION 'post-apply: RLS is off on staking_session_changes';
  END IF;
  IF (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'staking_session_changes') <> 2
     OR NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'staking_session_changes'
                    AND policyname = 'Users can view own staking session changes' AND cmd = 'SELECT')
     OR NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'staking_session_changes'
                    AND policyname = 'Users can delete own staking session changes' AND cmd = 'DELETE') THEN
    RAISE EXCEPTION 'post-apply: expected exactly the own-rows SELECT and DELETE policies on staking_session_changes';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.staking_session_changes', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.staking_session_changes', 'DELETE')
     OR NOT has_table_privilege('service_role', 'public.staking_session_changes', 'SELECT') THEN
    RAISE EXCEPTION 'post-apply: an intended grant on staking_session_changes is missing';
  END IF;
  FOREACH op IN ARRAY ARRAY['INSERT','UPDATE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
    IF has_table_privilege('authenticated', 'public.staking_session_changes', op)
       OR has_table_privilege('anon', 'public.staking_session_changes', op)
       OR has_table_privilege('service_role', 'public.staking_session_changes', op) THEN
      RAISE EXCEPTION 'post-apply: a client or service role holds % on staking_session_changes', op;
    END IF;
  END LOOP;
  IF has_table_privilege('anon', 'public.staking_session_changes', 'SELECT')
     OR has_table_privilege('service_role', 'public.staking_session_changes', 'DELETE') THEN
    RAISE EXCEPTION 'post-apply: anon can read, or service_role can delete, staking_session_changes';
  END IF;
  IF has_sequence_privilege('anon', 'public.staking_session_changes_id_seq', 'USAGE')
     OR has_sequence_privilege('authenticated', 'public.staking_session_changes_id_seq', 'USAGE')
     OR has_sequence_privilege('service_role', 'public.staking_session_changes_id_seq', 'USAGE') THEN
    RAISE EXCEPTION 'post-apply: a client or service role can use the staking history id sequence';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.staking_sessions'::regclass AND NOT tgisinternal
                 AND tgname = 'staking_session_changes_on_entry_delete' AND tgenabled = 'O') THEN
    RAISE EXCEPTION 'post-apply: staking_session_changes_on_entry_delete missing or disabled';
  END IF;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.fn_staking_session_record_entry_delete()'::regprocedure)
     OR NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid = 'public.fn_staking_session_record_entry_delete()'::regprocedure
                    AND proconfig::text LIKE '%search_path=%') THEN
    RAISE EXCEPTION 'post-apply: trigger function must be SECURITY DEFINER with a pinned search_path';
  END IF;
  IF has_function_privilege('authenticated', 'public.fn_staking_session_record_entry_delete()', 'EXECUTE')
     OR has_function_privilege('anon', 'public.fn_staking_session_record_entry_delete()', 'EXECUTE') THEN
    RAISE EXCEPTION 'post-apply: a client role can execute the trigger function';
  END IF;
END
$post$;

COMMIT;

-- ═══════════════════════════════════════════════════════════════════════
-- ROLLBACK (drops recorded staking-link history; ship the client revert first):
-- BEGIN;
-- SET LOCAL lock_timeout = '2s';
-- DROP TRIGGER IF EXISTS staking_session_changes_on_entry_delete ON public.staking_sessions;
-- DROP FUNCTION IF EXISTS public.fn_staking_session_record_entry_delete();
-- DROP TABLE IF EXISTS public.staking_session_changes;
-- DROP INDEX IF EXISTS public.bankroll_receipts_released_from_idx;
-- ALTER TABLE public.bankroll_receipts DROP CONSTRAINT IF EXISTS bankroll_receipts_release_is_whole;
-- ALTER TABLE public.bankroll_receipts DROP COLUMN IF EXISTS released_at, DROP COLUMN IF EXISTS released_from_entry_id;
-- COMMIT;
-- ═══════════════════════════════════════════════════════════════════════
