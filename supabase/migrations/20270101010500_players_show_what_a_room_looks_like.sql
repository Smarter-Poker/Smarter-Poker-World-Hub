-- 20270101010500_players_show_what_a_room_looks_like.sql
-- TIER: 3. AUTHOR: Poker Near Me (claude).
-- AFFECTS: new table public.pnm_venue_photos; new trigger function
-- public.pnm_venue_photo_tells_staff() and its trigger on that table.
-- IRREVERSIBLE: no. Roll back with DROP TABLE and DROP FUNCTION.
--
-- WHY: 366 of 522 rooms have no photo and a player had no way to add one: the
-- only photo table was read by one page and held eight placeholder pictures
-- belonging to no room. A player's photo waits here until the owner approves
-- it. Only the server reads or writes this table. The owner is told once an
-- hour at most, and never about the test players. user_id has no foreign key: a
-- link to a live table locks it while this is installed.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $pre$ BEGIN
 IF to_regclass('public.pnm_venue_photos') IS NOT NULL OR to_regprocedure('public.pnm_venue_photo_tells_staff()') IS NOT NULL
  OR to_regclass('public.push_outbox') IS NULL OR to_regclass('public.bug_report_routing') IS NULL
 THEN RAISE EXCEPTION 'pre-flight failed: venue photo objects drifted'; END IF;
END $pre$;

CREATE TABLE public.pnm_venue_photos(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 venue_id integer NOT NULL REFERENCES public.poker_venues(id) ON DELETE CASCADE,
 user_id uuid NOT NULL,
 path text NOT NULL UNIQUE CHECK(path ~ '^venue-photos/[0-9]+/[0-9a-f-]{36}\.(jpg|png|webp)$'),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 created_at timestamptz NOT NULL DEFAULT now(), decided_at timestamptz, decided_by uuid,
 CHECK((status='pending')=(decided_at IS NULL)), CHECK((status='pending')=(decided_by IS NULL))
);
CREATE INDEX pnm_venue_photos_shown ON public.pnm_venue_photos(venue_id,status,created_at DESC);
CREATE INDEX pnm_venue_photos_by_player ON public.pnm_venue_photos(user_id,created_at DESC);
ALTER TABLE public.pnm_venue_photos ENABLE ROW LEVEL SECURITY;
CREATE POLICY internal_only ON public.pnm_venue_photos FOR ALL USING(false) WITH CHECK(false);
REVOKE ALL ON TABLE public.pnm_venue_photos FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON TABLE public.pnm_venue_photos TO service_role;

CREATE FUNCTION public.pnm_venue_photo_tells_staff() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE cfg public.bug_report_routing%ROWTYPE; room text;
BEGIN
 IF EXISTS(SELECT 1 FROM auth.users u WHERE u.id=NEW.user_id AND u.email LIKE '%@probe.smarter.poker') THEN RETURN NULL; END IF;
 SELECT * INTO cfg FROM public.bug_report_routing WHERE id;
 IF cfg.recipient_user_id IS NULL OR EXISTS(SELECT 1 FROM public.push_outbox o WHERE o.tag='venue_photo_waiting' AND o.recipient_user_id=cfg.recipient_user_id AND o.created_at>now()-interval '1 hour') THEN RETURN NULL; END IF;
 SELECT v.name INTO room FROM public.poker_venues v WHERE v.id=NEW.venue_id;
 INSERT INTO public.push_outbox(recipient_user_id,title,body,url,event,tag,status,related_entity_id)
 VALUES(cfg.recipient_user_id,'A Room Photo Is Waiting',left('A Player Added A Photo Of '||coalesce(room,'A Room')||'. Approve It Or Turn It Down.',300),'/admin/venue-reports#photos','bug_report','venue_photo_waiting','pending',NEW.id);
 RETURN NULL;
EXCEPTION WHEN OTHERS THEN
 RAISE WARNING 'venue photo % not announced: %',NEW.id,SQLERRM; RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.pnm_venue_photo_tells_staff() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER pnm_venue_photo_tells_staff AFTER INSERT ON public.pnm_venue_photos FOR EACH ROW EXECUTE FUNCTION public.pnm_venue_photo_tells_staff();

DO $post$ BEGIN
 IF has_table_privilege('anon','public.pnm_venue_photos','SELECT') OR has_table_privilege('authenticated','public.pnm_venue_photos','INSERT')
  OR NOT has_table_privilege('service_role','public.pnm_venue_photos','INSERT')
 THEN RAISE EXCEPTION 'venue photo access is wrong'; END IF;
END $post$;
COMMIT;
