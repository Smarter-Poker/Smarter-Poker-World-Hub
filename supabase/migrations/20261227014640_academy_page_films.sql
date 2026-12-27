-- Tier 1. Poker Academy / Codex. Additive storage configuration only.
-- The existing voice bucket is restricted to 10 MB audio. Give the public
-- course videos their own immutable paths without granting client writes.
-- To retire, remove the player references before archiving the objects.
BEGIN;

DO $check$
BEGIN
  IF EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'academy-films' OR name = 'academy-films') THEN
    RAISE EXCEPTION 'Academy film namespace already in use';
  END IF;
END $check$;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('academy-films', 'academy-films', true, 134217728, ARRAY['video/mp4']::text[]);

DO $verify$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets
    WHERE id = 'academy-films' AND name = id AND public
      AND file_size_limit = 134217728
      AND allowed_mime_types = ARRAY['video/mp4']::text[]
  ) THEN
    RAISE EXCEPTION 'Incorrect Academy film delivery configuration';
  END IF;
END $verify$;

COMMIT;
