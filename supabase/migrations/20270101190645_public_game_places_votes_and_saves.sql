-- TIER: 3. Four new service-only tables, one new function and six new columns with no effect on existing rows.
-- @live-proof: to_regclass('public.pnm_game_votes') IS NOT NULL
--
-- Why. 2027-01-01: a public poker night had a town and no street, so a player could not
-- get directions. A town missing from the fixed list in the code had no distance, so its
-- games dropped out of every nearby search. Nobody could tell us a game had ended, save
-- one for later, or see how often a listing was called. A second source that printed a
-- different number had nowhere to be written down.
--
-- ROLLBACK:
-- BEGIN;
-- DROP FUNCTION public.pnm_game_tap(uuid, text);
-- DROP TABLE public.pnm_game_taps, public.pnm_game_saves, public.pnm_game_votes, public.pnm_game_towns;
-- ALTER TABLE public.pnm_game_contacts DROP COLUMN address, DROP COLUMN lat, DROP COLUMN lng,
--  DROP COLUMN logo_hidden, DROP COLUMN other_phone, DROP COLUMN phone_checked_on;
-- COMMIT;
BEGIN;
SET LOCAL lock_timeout='3s';
DO $pre$
BEGIN
 IF to_regclass('public.pnm_game_votes') IS NOT NULL OR to_regprocedure('public.pnm_game_tap(uuid,text)') IS NOT NULL
 THEN RAISE EXCEPTION 'Already installed'; END IF;
END $pre$;

ALTER TABLE public.pnm_game_contacts
 ADD COLUMN address text CHECK (length(address) BETWEEN 5 AND 160),
 ADD COLUMN lat double precision CHECK (lat BETWEEN 17 AND 72),
 ADD COLUMN lng double precision CHECK (lng BETWEEN -180 AND -64),
 ADD COLUMN logo_hidden boolean NOT NULL DEFAULT false,
 -- What a second public source prints, kept only while it disagrees with the number shown.
 ADD COLUMN other_phone text CHECK (other_phone ~ '^[+]1[2-9][0-9]{9}$'),
 ADD COLUMN phone_checked_on date,
 ADD CONSTRAINT pnm_game_contacts_point_check CHECK ((lat IS NULL) = (lng IS NULL)),
 -- A private host's street is never kept, so no page can ever show it.
 ADD CONSTRAINT pnm_game_contacts_private_place_check
  CHECK (kind <> 'home_group' OR (address IS NULL AND lat IS NULL AND other_phone IS NULL));

-- Towns looked up after the list in geoDirectoryServer.mjs was written.
CREATE TABLE public.pnm_game_towns (
 state text NOT NULL CHECK (state ~ '^[A-Z]{2}$'),
 city text NOT NULL CHECK (length(city) BETWEEN 1 AND 60),
 lat double precision NOT NULL CHECK (lat BETWEEN 17 AND 72),
 lng double precision NOT NULL CHECK (lng BETWEEN -180 AND -64),
 found_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (state, city)
);
CREATE TABLE public.pnm_game_votes (
 listing_id uuid NOT NULL REFERENCES public.pnm_game_imports(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 vote text NOT NULL CHECK (vote IN ('running','closed')),
 voted_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (listing_id, user_id)
);
CREATE INDEX pnm_game_votes_user_idx ON public.pnm_game_votes(user_id);
CREATE TABLE public.pnm_game_saves (
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 listing_id uuid NOT NULL REFERENCES public.pnm_game_imports(id) ON DELETE CASCADE,
 saved_at timestamptz NOT NULL DEFAULT now(),
 reminded_on date,
 PRIMARY KEY (user_id, listing_id)
);
CREATE INDEX pnm_game_saves_listing_idx ON public.pnm_game_saves(listing_id);
-- A count per listing and day. Who tapped is never written.
CREATE TABLE public.pnm_game_taps (
 listing_id uuid NOT NULL REFERENCES public.pnm_game_imports(id) ON DELETE CASCADE,
 day date NOT NULL,
 kind text NOT NULL CHECK (kind IN ('call','email','page','directions')),
 taps integer NOT NULL DEFAULT 1 CHECK (taps > 0),
 PRIMARY KEY (listing_id, day, kind)
);

ALTER TABLE public.pnm_game_towns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pnm_game_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pnm_game_saves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pnm_game_taps ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pnm_game_towns, public.pnm_game_votes, public.pnm_game_saves, public.pnm_game_taps
 FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.pnm_game_towns, public.pnm_game_votes, public.pnm_game_saves, public.pnm_game_taps TO service_role;
CREATE POLICY pnm_service_only ON public.pnm_game_towns FOR ALL TO service_role USING (true) WITH CHECK (true); -- public-ok: service_role only, no client grant
CREATE POLICY pnm_service_only ON public.pnm_game_votes FOR ALL TO service_role USING (true) WITH CHECK (true); -- public-ok: service_role only, no client grant
CREATE POLICY pnm_service_only ON public.pnm_game_saves FOR ALL TO service_role USING (true) WITH CHECK (true); -- public-ok: service_role only, no client grant
CREATE POLICY pnm_service_only ON public.pnm_game_taps FOR ALL TO service_role USING (true) WITH CHECK (true); -- public-ok: service_role only, no client grant

-- Two taps at the same moment must both count, so the database adds them up.
CREATE FUNCTION public.pnm_game_tap(p_listing uuid, p_kind text) RETURNS void
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $fn$
 INSERT INTO public.pnm_game_taps AS t (listing_id, day, kind)
 SELECT i.id, (now() AT TIME ZONE 'America/Chicago')::date, p_kind
 FROM public.pnm_game_imports i WHERE i.id = p_listing AND i.status = 'published'
 ON CONFLICT (listing_id, day, kind) DO UPDATE SET taps = t.taps + 1;
$fn$;
REVOKE ALL ON FUNCTION public.pnm_game_tap(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pnm_game_tap(uuid, text) TO service_role;

DO $post$
DECLARE r text;
BEGIN
 FOREACH r IN ARRAY ARRAY['pnm_game_towns','pnm_game_votes','pnm_game_saves','pnm_game_taps'] LOOP
  IF has_table_privilege('anon','public.'||r,'SELECT') OR has_table_privilege('authenticated','public.'||r,'SELECT')
  OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid=('public.'||r)::regclass)
  THEN RAISE EXCEPTION 'Private relation required: %', r; END IF;
 END LOOP;
 IF has_function_privilege('anon','public.pnm_game_tap(uuid,text)','EXECUTE')
 OR has_function_privilege('authenticated','public.pnm_game_tap(uuid,text)','EXECUTE')
 THEN RAISE EXCEPTION 'Private function required'; END IF;
END $post$;
COMMIT;
