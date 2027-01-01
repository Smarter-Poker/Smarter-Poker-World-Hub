-- TIER: 3. One new service-only table and one new column with a default. No existing row changes meaning.
-- @live-proof: to_regclass('public.pnm_game_contacts') IS NOT NULL
--
-- Why. Every public game had to come from a machine-readable calendar, and only six
-- organizers in the country publish one we may read, so the registry stayed empty.
-- A bar, lodge or league night is normally one page a person reads. Nothing could
-- hold that page's organizer, phone or email either, so no game ever had a contact.
--
-- ROLLBACK:
-- BEGIN;
-- DROP TABLE public.pnm_game_contacts;
-- ALTER TABLE public.pnm_game_sources DROP COLUMN read_by;
-- COMMIT;
BEGIN;
SET LOCAL lock_timeout='3s';
ALTER TABLE public.pnm_game_sources ADD COLUMN read_by text NOT NULL DEFAULT 'collector'
 CONSTRAINT pnm_game_sources_read_by_check CHECK (read_by IN ('collector','person'));
CREATE TABLE public.pnm_game_contacts (
 -- One per game, because a league's page may name ten bars with ten phone numbers.
 listing_id uuid PRIMARY KEY REFERENCES public.pnm_game_imports(id) ON DELETE CASCADE,
 organizer text NOT NULL CHECK (length(organizer) BETWEEN 3 AND 80),
 kind text NOT NULL CHECK (kind IN ('bar_league','bar','vfw','legion','elks','moose','eagles','kofc','senior','community','charity','home_group','other_club')),
 phone text CHECK (phone ~ '^[+]1[2-9][0-9]{9}$'),
 email text CHECK (email = lower(email) AND email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][a-z]{2,}$' AND length(email) <= 254),
 contact_url text CHECK (contact_url LIKE 'https://%' AND length(contact_url) <= 500),
 proof_url text NOT NULL CHECK (proof_url ~ '^https?://' AND length(proof_url) <= 500),
 checked_on date NOT NULL,
 -- A private host is reached through the public page they chose. Their own number or
 -- address is never kept here.
 CHECK (kind <> 'home_group' OR (phone IS NULL AND email IS NULL)),
 CHECK (phone IS NOT NULL OR email IS NOT NULL OR contact_url IS NOT NULL)
);
ALTER TABLE public.pnm_game_contacts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pnm_game_contacts FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.pnm_game_contacts TO service_role;
CREATE POLICY pnm_service_only ON public.pnm_game_contacts FOR ALL TO service_role USING (true) WITH CHECK (true); -- public-ok: service_role only, no client grant
DO $post$
BEGIN
 IF has_table_privilege('anon','public.pnm_game_contacts','SELECT') OR has_table_privilege('authenticated','public.pnm_game_contacts','SELECT')
 OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.pnm_game_contacts'::regclass)
 THEN RAISE EXCEPTION 'Private contact relation required'; END IF;
END $post$;
COMMIT;
