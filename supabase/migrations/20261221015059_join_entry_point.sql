-- Tier 2. Record only the authoritative entry route. Leave older events unknown.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$ BEGIN
 IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.club_join_admissions'::regclass)
 OR EXISTS(SELECT FROM pg_attribute WHERE attrelid='public.club_join_admissions'::regclass AND attname='entry_point' AND NOT attisdropped)
 THEN RAISE EXCEPTION 'unexpected admission schema'; END IF;
END $pre$;
ALTER TABLE public.club_join_admissions ADD COLUMN entry_point text;
DO $post$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_attribute WHERE attrelid='public.club_join_admissions'::regclass AND attname='entry_point' AND NOT attisdropped)
 THEN RAISE EXCEPTION 'missing entry point'; END IF;
END $post$;
COMMIT;
-- ROLLBACK after the admission functions. Preserve any recorded entry routes.
-- BEGIN;
-- ALTER TABLE public.club_join_admissions RENAME COLUMN entry_point TO retired_entry_point;
-- COMMIT;
