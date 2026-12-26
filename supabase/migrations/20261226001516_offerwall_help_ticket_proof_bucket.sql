-- 20261226001516_offerwall_help_ticket_proof_bucket.sql
-- TIER: 2 (one new private storage bucket). AFFECTS: storage.buckets (one row),
-- storage.objects (one restrictive policy). INSTALL: before the code that uses it.
-- Without the bucket a help ticket still opens and says the picture was not saved.
--
-- WHY
--   A player may add one picture to a Micro Task help ticket. It can show a name or
--   an account number, so it is private: only the server reads and writes it, and
--   staff open it through a link that lasts five minutes. The object is named by
--   the ticket's id. The daily upload cleanup deletes it 30 days after the ticket
--   is closed (src/lib/offerwall/proof.mjs).
--   Same shape as operator-export-artifacts (20261010035733): the policy is
--   restrictive, so no broader storage policy can open it.
--
-- ROLLBACK (after emptying the bucket):
--   DROP POLICY help_ticket_proof_private ON storage.objects;
--   DELETE FROM storage.buckets WHERE id = 'help-ticket-proof';

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('help-ticket-proof', 'help-ticket-proof', false, 4194304, ARRAY['image/jpeg', 'image/png', 'image/webp']);

CREATE POLICY help_ticket_proof_private ON storage.objects AS RESTRICTIVE FOR ALL TO anon, authenticated
  USING (bucket_id <> 'help-ticket-proof') WITH CHECK (bucket_id <> 'help-ticket-proof');

DO $check$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'help-ticket-proof' AND NOT public) THEN
    RAISE EXCEPTION 'help-ticket-proof is not private';
  END IF;
END
$check$;

COMMIT;
