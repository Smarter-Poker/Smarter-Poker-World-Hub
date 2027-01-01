-- 20270101011000_room_photo_grants_are_stated_in_full.sql
-- TIER: 3. AUTHOR: Poker Near Me (claude).
-- AFFECTS: grants on public.pnm_venue_photos only.
-- IRREVERSIBLE: no. Roll back with GRANT ALL to service_role.
--
-- WHY: 20270101010500 added the four grants the server uses without first
-- taking back what a new table is given by default, so the server role also
-- held TRUNCATE, REFERENCES and TRIGGER. It needs none of them.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $pre$ BEGIN
 IF to_regclass('public.pnm_venue_photos') IS NULL THEN RAISE EXCEPTION 'pre-flight failed: pnm_venue_photos is missing'; END IF;
END $pre$;
REVOKE ALL ON TABLE public.pnm_venue_photos FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE,DELETE ON TABLE public.pnm_venue_photos TO service_role;
DO $post$ BEGIN
 IF has_table_privilege('service_role','public.pnm_venue_photos','TRUNCATE') OR NOT has_table_privilege('service_role','public.pnm_venue_photos','DELETE')
  OR has_table_privilege('anon','public.pnm_venue_photos','SELECT')
 THEN RAISE EXCEPTION 'room photo grants are wrong'; END IF;
END $post$;
COMMIT;
