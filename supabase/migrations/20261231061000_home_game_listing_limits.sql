-- TIER: 3
-- AFFECTS: new triggers a_hg_listing_limits and hg_copied_listing on commander_home_groups;
--   hg_reports.reporter may be empty; hg_trust_events accepts the kind new_group;
--   smarter_private.hg_trust_limit.
-- IRREVERSIBLE: no. No row is changed. Every existing group stays as it is.
-- periodic-work: none.
-- @live-proof: EXISTS (SELECT 1 FROM pg_catalog.pg_trigger WHERE tgrelid = 'public.commander_home_groups'::regclass AND tgname = 'a_hg_listing_limits' AND tgenabled = 'O')
-- @live-proof: EXISTS (SELECT 1 FROM pg_catalog.pg_trigger WHERE tgrelid = 'public.commander_home_groups'::regclass AND tgname = 'hg_copied_listing' AND tgenabled = 'O')
-- @live-proof: md5(pg_get_functiondef('smarter_private.hg_trust_limit(text)'::regprocedure)) = '90eaee28075d0ca5563f460480d93244'
--
-- WHY: listing and hosting a home game is free, so a card no longer slows spam.
-- fn_hg_enforce_quotas_on_write caps an account at twenty active groups, but it
-- returns early for service_role, and the create route inserts as service_role,
-- so a group made on the site was never counted. These limits belong to the
-- owner of the group, whichever role writes the row:
--   20 active groups (GROUP_QUOTA_EXCEEDED, the installed number);
--   3 new groups in 24 hours (RATE_LIMITED, kind new_group). It is counted in
--     hg_trust_events, so deleting a group does not give the turn back;
--   5 public groups (PUBLIC_LISTING_QUOTA_EXCEEDED);
--   one public listing per name, city and state (DUPLICATE_LISTING).
-- The last two are asked only when a group becomes public: created public, made
-- public, or reopened. A group that is already public is never closed and never
-- refused an edit. Like the installed quota, a write with no request role
-- (maintenance, a migration) is exempt; nobody on the web has that.
-- A listing that copies another public listing is not refused, because two
-- hosts may honestly pick one name. It goes to the Home Game reports staff
-- already answer, with no reporter, because no player sent it.
--
-- ROLLBACK: drop both triggers, then hg_listing_limits(), hg_copied_listing() and
-- hg_listing_key(text,text,text); remove WHEN 'new_group' THEN 3 from hg_trust_limit.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

ALTER TABLE public.hg_reports ALTER COLUMN reporter DROP NOT NULL;
ALTER TABLE public.hg_trust_events DROP CONSTRAINT hg_trust_events_kind_check;
ALTER TABLE public.hg_trust_events ADD CONSTRAINT hg_trust_events_kind_check
 CHECK (kind IN ('join','invitation','announcement','report','safety','feedback','age_flag','new_group'));

DO $migration$
DECLARE body text := pg_get_functiondef('smarter_private.hg_trust_limit(text)'::regprocedure);
 was text := $x$WHEN 'age_flag' THEN 10 END$x$;
BEGIN
 IF md5(body) <> 'b7b4fd56205b2902fa9942c370b2bf19' OR (length(body) - length(replace(body, was, ''))) / length(was) <> 1 THEN
  RAISE EXCEPTION 'HOME_GAMES_PREIMAGE_CHANGED: hg_trust_limit' USING ERRCODE='55000'; END IF;
 EXECUTE replace(body, was, $x$WHEN 'age_flag' THEN 10 WHEN 'new_group' THEN 3 END$x$);
 IF md5(pg_get_functiondef('smarter_private.hg_trust_limit(text)'::regprocedure)) IS DISTINCT FROM '90eaee28075d0ca5563f460480d93244' THEN
  RAISE EXCEPTION 'Post-image differs for hg_trust_limit (%)', md5(pg_get_functiondef('smarter_private.hg_trust_limit(text)'::regprocedure)); END IF;
END $migration$;

-- "The Friday Game!" and "the friday  game" are one name. Only spaces and
-- punctuation go, so a name in another alphabet keeps its letters.
CREATE FUNCTION smarter_private.hg_listing_key(p_name text, p_city text, p_state text)
 RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
 SELECT regexp_replace(lower(coalesce(p_name, '')), '[[:space:][:punct:]]+', '', 'g')
  || '|' || regexp_replace(lower(coalesce(p_city, '')), '[[:space:][:punct:]]+', '', 'g')
  || '|' || regexp_replace(lower(coalesce(p_state, '')), '[[:space:][:punct:]]+', '', 'g')
$$;
REVOKE ALL ON FUNCTION smarter_private.hg_listing_key(text, text, text) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION smarter_private.hg_listing_limits()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
 IF NEW.owner_id IS NULL OR auth.role() IS NULL THEN RETURN NEW; END IF;
 -- One account at a time, so two requests together cannot both be the last allowed.
 PERFORM pg_advisory_xact_lock(hashtextextended('hg_listing:' || NEW.owner_id::text, 0));
 IF NEW.is_active IS TRUE AND NEW.is_private IS FALSE
    AND (TG_OP = 'INSERT' OR OLD.is_active IS NOT TRUE OR OLD.is_private IS NOT FALSE) THEN
   IF EXISTS (SELECT 1 FROM public.commander_home_groups h
      WHERE h.owner_id = NEW.owner_id AND h.id <> NEW.id AND h.is_active AND h.is_private IS FALSE
        AND smarter_private.hg_listing_key(h.name, h.city, h.state) = smarter_private.hg_listing_key(NEW.name, NEW.city, NEW.state)) THEN
     RAISE EXCEPTION 'DUPLICATE_LISTING' USING ERRCODE='P0001',
       HINT = 'You Already Have A Public Home Game With This Name In This City';
   END IF;
   IF (SELECT count(*) FROM public.commander_home_groups h
      WHERE h.owner_id = NEW.owner_id AND h.id <> NEW.id AND h.is_active AND h.is_private IS FALSE) >= 5 THEN
     RAISE EXCEPTION 'PUBLIC_LISTING_QUOTA_EXCEEDED' USING ERRCODE='P0001',
       HINT = 'You Can Have Five Public Home Games At A Time';
   END IF;
 END IF;
 IF TG_OP = 'INSERT' THEN
   IF (SELECT count(*) FROM public.commander_home_groups h WHERE h.owner_id = NEW.owner_id AND h.is_active) >= 20 THEN
     RAISE EXCEPTION 'GROUP_QUOTA_EXCEEDED' USING ERRCODE='P0001', HINT = 'You Can Have Twenty Active Home Games At A Time';
   END IF;
   PERFORM smarter_private.hg_trust_take('new_group', NEW.owner_id);
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION smarter_private.hg_listing_limits() FROM PUBLIC, anon, authenticated, service_role;
-- After a_hg_group_gates and a_hg_host_terms, so a missing phone or missing terms is said first.
CREATE TRIGGER a_hg_listing_limits BEFORE INSERT OR UPDATE OF is_private, is_active ON public.commander_home_groups
 FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_listing_limits();

CREATE FUNCTION smarter_private.hg_copied_listing()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
 key_ text := smarter_private.hg_listing_key(NEW.name, NEW.city, NEW.state);
 renamed boolean := false; other record; copy_ uuid; says text;
BEGIN
 IF NEW.is_active IS NOT TRUE OR NEW.is_private IS NOT FALSE THEN RETURN NULL; END IF;
 IF TG_OP = 'UPDATE' THEN
   renamed := smarter_private.hg_listing_key(OLD.name, OLD.city, OLD.state) <> key_;
   IF NOT renamed AND OLD.is_active IS TRUE AND OLD.is_private IS FALSE THEN RETURN NULL; END IF;
 END IF;
 SELECT h.id, h.created_at, h.owner_id INTO other FROM public.commander_home_groups h
  WHERE h.id <> NEW.id AND h.is_active AND h.is_private IS FALSE
    AND smarter_private.hg_listing_key(h.name, h.city, h.state) = key_
  ORDER BY h.created_at, h.id LIMIT 1;
 IF NOT FOUND THEN RETURN NULL; END IF;
 -- The copy is the one that took the name: the one renamed now, else the newer group.
 copy_ := CASE WHEN NOT renamed AND other.created_at > NEW.created_at THEN other.id ELSE NEW.id END;
 says := 'Automatic Check: This Listing Has The Same Name, City And State As Another Public Home Game '
  || CASE WHEN other.owner_id IS NOT DISTINCT FROM NEW.owner_id THEN 'From The Same Account' ELSE 'From A Different Account' END
  || ', Created ' || to_char(CASE WHEN copy_ = NEW.id THEN other.created_at ELSE NEW.created_at END AT TIME ZONE 'America/Chicago', 'YYYY-MM-DD')
  || '. It Is Still Listed.';
 -- Said once: a pair staff already answered is not raised again.
 INSERT INTO public.hg_reports(group_id, reporter, target, topic, note)
  SELECT copy_, NULL, 'listing', 'misleading', says
   WHERE NOT EXISTS (SELECT 1 FROM public.hg_reports r
    WHERE r.group_id = copy_ AND r.reporter IS NULL AND (r.resolved_at IS NULL OR r.note = says));
 RETURN NULL;
EXCEPTION WHEN OTHERS THEN
 -- A host's listing is never lost because a staff report was not written.
 RAISE WARNING 'hg_copied_listing: % was not reported, SQLSTATE %', NEW.id, SQLSTATE;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION smarter_private.hg_copied_listing() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER hg_copied_listing AFTER INSERT OR UPDATE OF name, city, state, is_private, is_active ON public.commander_home_groups
 FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_copied_listing();

-- @probe-for: smarter_private.hg_trust_limit
DO $probe$
BEGIN
 IF smarter_private.hg_trust_limit('new_group') IS DISTINCT FROM 3 OR smarter_private.hg_trust_limit('join') IS DISTINCT FROM 10 THEN
  RAISE EXCEPTION 'post-apply assertion failed: daily limits'; END IF;
 IF smarter_private.hg_listing_key('The Friday Game!', 'St. Louis', 'MO') <> smarter_private.hg_listing_key('the  friday game', 'st louis', 'mo') THEN
  RAISE EXCEPTION 'post-apply assertion failed: listing key'; END IF;
END $probe$;
COMMIT;
