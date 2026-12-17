-- ═══════════════════════════════════════════════════════════════════════
-- 20261217152914_home_game_trust_safety.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        3
-- AUTHOR:      Claude (Home Games trust, safety and legal lane)
-- AFFECTS:     new tables public.hg_terms_acceptance, public.hg_reports,
--              smarter_private.hg_trust_events; new functions and triggers on
--              commander_home_groups, commander_home_members, commander_home_games,
--              hg_invitations, commander_home_announcement_receipts, profiles;
--              FK delete actions on commander_home_groups.owner_id,
--              commander_home_games.host_id, commander_home_members.added_by_user_id,
--              commander_home_game_tables.created_by,
--              commander_home_seat_reservations.user_id / claimed_by_user_id.
-- IRREVERSIBLE: no (rollback section at the end)
--
-- WHY:
--   Home Games had no database-enforced trust boundary. A group could be
--   created by someone who never agreed that hosts take no rake; a player
--   could request a seat without confirming legal age; listing text could
--   advertise a house cut; nothing limited join requests, one-time links or
--   announcements per day; a non-member had nowhere to report a listing;
--   closing a group left upcoming games, pending requests, arrival details
--   and live links behind; and an account could not be deleted at all,
--   because commander_home_groups.owner_id and commander_home_games.host_id
--   RESTRICT the profile delete and four columns block auth.users with
--   NO ACTION foreign keys. Every rule lives here, in the database, so no
--   client, Commander route or service-role script can skip it.
--
-- HOW:
--   1. Terms: hg_terms_acceptance + hg_accept_terms(kind, version). The one
--      definition of the current versions is smarter_private.hg_terms_version.
--      BEFORE INSERT on commander_home_groups refuses HOST_TERMS_REQUIRED for
--      an owner_id (not auth.uid(): Commander inserts with the service role)
--      without the current host terms. Existing groups are untouched.
--   2. Age: a self-initiated membership request (auth.uid() = user_id, an
--      insert or a move into pending/approved) needs player_age terms
--      (AGE_CONFIRMATION_REQUIRED) and counts toward 10 per day (RATE_LIMITED).
--      Host roster rows (no user_id) and host/service writes are not requests.
--   3. Listing text: smarter_private.hg_listing_text_problem(text) screens
--      name, tagline and description (LISTING_TEXT_NOT_ALLOWED). The rule
--      list is mirrored byte for byte in src/lib/home-games/listingText.mjs.
--   4. Reports: public.hg_reports via hg_report_group (5 per reporter per day,
--      any signed-in viewer of a public listing or a member), read by staff
--      through hg_report_ops (listingReports, listingReportsOpen,
--      listingReportTopics; hg_plan_ops already owns the key 'reports') and
--      closed with hg_close_report.
--   5. Limits: one counter (smarter_private.hg_trust_events) for join requests
--      (10/user/day), one-time invitations (50/host/day) and group
--      announcements through commander_home_announce (20/group/day).
--   6. Leaving: deactivating a group cancels its upcoming games through the
--      normal status path, removes pending requests, deletes arrival plans,
--      revokes links; photos and history stay. Deleting a profile cancels the
--      games the person hosts, deactivates and un-owns their groups, and nulls
--      or deletes every other Home Games reference to them.
--   7. Expiry without a scheduler: a game becoming completed or cancelled
--      drops its address, location notes, attendee notes, arrival plan and
--      pending seat offers; expired links are deleted whenever a link for the
--      same group is created or redeemed.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.commander_home_groups') IS NULL
     OR to_regclass('public.commander_home_members') IS NULL
     OR to_regclass('public.commander_home_games') IS NULL
     OR to_regclass('public.hg_invitations') IS NULL
     OR to_regclass('public.hg_plans') IS NULL
     OR to_regclass('public.hg_seat_queue') IS NULL
     OR to_regclass('public.commander_home_announcement_receipts') IS NULL
     OR to_regclass('public.profiles') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: Home Games tables are missing';
  END IF;
  IF to_regclass('public.hg_terms_acceptance') IS NOT NULL OR to_regclass('public.hg_reports') IS NOT NULL THEN
    RAISE EXCEPTION 'pre-flight failed: trust tables already exist';
  END IF;
END $$;

-- ─────────────────────────── 1. Terms ───────────────────────────
-- The ONLY place the current versions are defined. src/lib/home-games/terms.mjs
-- carries the same numbers and a test reads both.
CREATE FUNCTION smarter_private.hg_terms_version(p_kind text) RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT CASE p_kind WHEN 'host' THEN 1 WHEN 'player_age' THEN 1 END
$$;

CREATE TABLE public.hg_terms_acceptance (
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK (kind IN ('host','player_age')),
 version integer NOT NULL CHECK (version > 0),
 accepted_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (user_id, kind, version)
);
ALTER TABLE public.hg_terms_acceptance ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.hg_terms_acceptance FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.hg_terms_acceptance TO authenticated, service_role;
CREATE POLICY hg_terms_own_rows ON public.hg_terms_acceptance FOR SELECT TO authenticated
 USING (user_id = auth.uid());

CREATE FUNCTION smarter_private.hg_has_terms(p_user uuid, p_kind text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog, public AS $$
 SELECT EXISTS (SELECT 1 FROM public.hg_terms_acceptance
   WHERE user_id = p_user AND kind = p_kind AND version = smarter_private.hg_terms_version(p_kind))
$$;

CREATE FUNCTION public.hg_accept_terms(p_kind text, p_version integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, public AS $$
DECLARE caller uuid := auth.uid(); current_version integer := smarter_private.hg_terms_version(p_kind);
 stamp timestamptz;
BEGIN
 IF caller IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE='42501'; END IF;
 IF current_version IS NULL THEN RAISE EXCEPTION 'TERMS_KIND_UNKNOWN' USING ERRCODE='22023'; END IF;
 IF p_version IS DISTINCT FROM current_version THEN
   RAISE EXCEPTION 'TERMS_VERSION_STALE' USING ERRCODE='22023',
     DETAIL = 'current version is '||current_version, HINT = 'Reload The Page To Read The Current Terms';
 END IF;
 INSERT INTO public.hg_terms_acceptance(user_id, kind, version) VALUES (caller, p_kind, p_version)
   ON CONFLICT (user_id, kind, version) DO NOTHING;
 SELECT accepted_at INTO stamp FROM public.hg_terms_acceptance
   WHERE user_id = caller AND kind = p_kind AND version = p_version;
 RETURN jsonb_build_object('accepted', true, 'kind', p_kind, 'version', p_version, 'acceptedAt', stamp);
END $$;

-- Checks the group's OWNER, never auth.uid(): Commander's create route and
-- create_home_group insert with the service role on the owner's behalf.
CREATE FUNCTION smarter_private.hg_require_host_terms() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, public AS $$
BEGIN
 IF NEW.owner_id IS NOT NULL AND NOT smarter_private.hg_has_terms(NEW.owner_id, 'host') THEN
   RAISE EXCEPTION 'HOST_TERMS_REQUIRED' USING ERRCODE='P0001',
     HINT = 'Accept The Home Game Host Terms Before Creating A Group';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER a_hg_host_terms BEFORE INSERT ON public.commander_home_groups
 FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_require_host_terms();

-- ───────────────────────── 5. Daily limits ─────────────────────────
CREATE FUNCTION smarter_private.hg_trust_limit(p_kind text) RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT CASE p_kind WHEN 'join' THEN 10 WHEN 'invitation' THEN 50 WHEN 'announcement' THEN 20 WHEN 'report' THEN 5 END
$$;

CREATE TABLE smarter_private.hg_trust_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 kind text NOT NULL CHECK (kind IN ('join','invitation','announcement','report')),
 actor uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 scope uuid,
 at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX hg_trust_events_actor ON smarter_private.hg_trust_events(kind, actor, at);
CREATE INDEX hg_trust_events_scope ON smarter_private.hg_trust_events(kind, scope, at) WHERE scope IS NOT NULL;
REVOKE ALL ON smarter_private.hg_trust_events FROM PUBLIC;

-- A scoped kind (announcement) counts per scope (the group); the others per
-- actor. A refused action raises, so it never consumes the allowance.
CREATE FUNCTION smarter_private.hg_trust_take(p_kind text, p_actor uuid, p_scope uuid DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, smarter_private AS $$
DECLARE cap integer := smarter_private.hg_trust_limit(p_kind); used integer;
BEGIN
 IF cap IS NULL OR p_actor IS NULL THEN RAISE EXCEPTION 'hg_trust_take: invalid %', p_kind; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('hg_trust:'||p_kind||':'||coalesce(p_scope, p_actor)::text, 0));
 DELETE FROM smarter_private.hg_trust_events WHERE kind = p_kind AND at <= clock_timestamp() - interval '24 hours'
   AND CASE WHEN p_scope IS NULL THEN actor = p_actor ELSE scope = p_scope END;
 SELECT count(*) INTO used FROM smarter_private.hg_trust_events
  WHERE kind = p_kind AND CASE WHEN p_scope IS NULL THEN actor = p_actor ELSE scope = p_scope END;
 IF used >= cap THEN
   RAISE EXCEPTION 'RATE_LIMITED' USING ERRCODE='P0001', DETAIL = p_kind,
     HINT = 'Daily limit of '||cap||' reached. Try again tomorrow.';
 END IF;
 INSERT INTO smarter_private.hg_trust_events(kind, actor, scope) VALUES (p_kind, p_actor, p_scope);
END $$;

-- ─────────────────────────── 2. Age ───────────────────────────
-- A join request is the user acting on their own row. Host roster entries
-- (no user_id), the owner row and host/service writes for someone else are not.
CREATE FUNCTION smarter_private.hg_join_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, public AS $$
BEGIN
 IF NEW.user_id IS NULL OR NEW.user_id IS DISTINCT FROM auth.uid() OR NEW.role = 'owner'
    OR NEW.status NOT IN ('pending','approved') THEN RETURN NEW; END IF;
 IF TG_OP = 'UPDATE' AND OLD.status IN ('pending','approved') AND OLD.user_id IS NOT DISTINCT FROM NEW.user_id THEN
   RETURN NEW;
 END IF;
 IF NOT smarter_private.hg_has_terms(NEW.user_id, 'player_age') THEN
   RAISE EXCEPTION 'AGE_CONFIRMATION_REQUIRED' USING ERRCODE='P0001',
     HINT = 'Confirm You Are At Least 21, Or The Legal Age For Poker Where You Live, Before Requesting A Seat';
 END IF;
 PERFORM smarter_private.hg_trust_take('join', NEW.user_id);
 RETURN NEW;
END $$;
CREATE TRIGGER a_hg_join_guard BEFORE INSERT OR UPDATE OF status, user_id ON public.commander_home_members
 FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_join_guard();

-- ───────────────────────── 3. Listing text ─────────────────────────
-- listing-rules:begin (mirrored in src/lib/home-games/listingText.mjs; a test compares them)
CREATE FUNCTION smarter_private.hg_listing_text_rules() RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $rules$
 SELECT ARRAY[
  'rake[sd]?',
  'raking',
  'rake\s+taken',
  'house\s+(?:fee|cut|take|edge|charge)s?',
  'seat\s+(?:fee|charge|rental)s?',
  'time\s+(?:charge|fee|collection)s?',
  'table\s+(?:fee|charge|rental)s?',
  'hosting\s+(?:fee|charge)s?',
  'host\s+(?:fee|charge)s?',
  'cover\s+charges?',
  'juice',
  'vig',
  'vigorish',
  'per[\s-]*hand\s+(?:fee|charge)s?',
  '(?:\d+(?:\.\d+)?\s*)?%\s*of\s+(?:the\s+)?pots?',
  'percent\s+of\s+(?:the\s+)?pots?'
 ]::text[]
$rules$;
-- Phrases that promise the opposite are removed before screening.
CREATE FUNCTION smarter_private.hg_listing_text_allowances() RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $rules$
 SELECT ARRAY[
  '(?:no|zero|never\s+an?y?|without\s+an?y?)\s+(?:rake|house\s+(?:fee|cut)|seat\s+(?:fee|charge)|time\s+charge|table\s+fee|hosting\s+fee)s?',
  'rake[\s-]*free'
 ]::text[]
$rules$;
-- listing-rules:end

CREATE FUNCTION smarter_private.hg_listing_text_problem(p_text text) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE body text; rule text; found text[];
BEGIN
 IF p_text IS NULL OR btrim(p_text) = '' THEN RETURN NULL; END IF;
 body := ' '||lower(p_text)||' ';
 FOREACH rule IN ARRAY smarter_private.hg_listing_text_allowances() LOOP
   body := regexp_replace(body, '(^|[^a-z0-9])(?:'||rule||')(?=$|[^a-z0-9])', '\1 ', 'g');
 END LOOP;
 FOREACH rule IN ARRAY smarter_private.hg_listing_text_rules() LOOP
   found := regexp_match(body, '(?:^|[^a-z0-9])('||rule||')(?:$|[^a-z0-9])');
   IF found IS NOT NULL THEN
     RETURN 'Remove "'||btrim(found[1])||'". Hosts Cannot Take A Rake, House Cut Or Any Fee For Hosting.';
   END IF;
 END LOOP;
 RETURN NULL;
END $$;

CREATE FUNCTION smarter_private.hg_screen_group_text() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, public AS $$
DECLARE problem text;
BEGIN
 -- Only text that is being written is screened, so a legacy row never blocks
 -- an unrelated update.
 IF TG_OP = 'INSERT' OR NEW.name IS DISTINCT FROM OLD.name THEN
   problem := smarter_private.hg_listing_text_problem(NEW.name); END IF;
 IF problem IS NULL AND (TG_OP = 'INSERT' OR NEW.tagline IS DISTINCT FROM OLD.tagline) THEN
   problem := smarter_private.hg_listing_text_problem(NEW.tagline); END IF;
 IF problem IS NULL AND (TG_OP = 'INSERT' OR NEW.description IS DISTINCT FROM OLD.description) THEN
   problem := smarter_private.hg_listing_text_problem(NEW.description); END IF;
 IF problem IS NOT NULL THEN
   RAISE EXCEPTION 'LISTING_TEXT_NOT_ALLOWED' USING ERRCODE='P0001', DETAIL = problem,
     HINT = 'Hosts Cannot Take A Rake, House Cut Or Any Fee For Hosting';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER a_hg_screen_group_text BEFORE INSERT OR UPDATE OF name, tagline, description
 ON public.commander_home_groups FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_screen_group_text();

-- ─────────────────────────── 4. Reports ───────────────────────────
-- hg_help.member_id is NOT NULL and points at a membership, so it cannot hold
-- a report from a signed-in non-member viewing a public listing.
CREATE TABLE public.hg_reports (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 group_id uuid NOT NULL REFERENCES public.commander_home_groups(id) ON DELETE CASCADE,
 reporter uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 target text NOT NULL CHECK (target IN ('listing','host')),
 topic text NOT NULL CHECK (topic IN ('rake','safety','underage','harassment','misleading','spam','other')),
 note text CHECK (note IS NULL OR char_length(note) <= 500),
 created_at timestamptz NOT NULL DEFAULT now(),
 resolved_at timestamptz,
 resolved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);
CREATE INDEX hg_reports_open ON public.hg_reports(created_at) WHERE resolved_at IS NULL;
CREATE UNIQUE INDEX hg_reports_one_open ON public.hg_reports(reporter, group_id, target) WHERE resolved_at IS NULL;
ALTER TABLE public.hg_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.hg_reports FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY internal_only ON public.hg_reports FOR ALL USING (false) WITH CHECK (false);

CREATE FUNCTION public.hg_report_group(p_group uuid, p_target text, p_topic text, p_note text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, public AS $$
DECLARE caller uuid := auth.uid(); g public.commander_home_groups%ROWTYPE; clean text := nullif(btrim(p_note), '');
 existing uuid; created uuid;
BEGIN
 IF caller IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE='42501'; END IF;
 IF p_target IS NULL OR p_target NOT IN ('listing','host')
    OR p_topic IS NULL OR p_topic NOT IN ('rake','safety','underage','harassment','misleading','spam','other')
    OR char_length(coalesce(clean, '')) > 500 THEN
   RAISE EXCEPTION 'INVALID_REPORT' USING ERRCODE='22023';
 END IF;
 SELECT * INTO g FROM public.commander_home_groups WHERE id = p_group AND is_active IS TRUE;
 IF NOT FOUND OR NOT (g.is_private IS FALSE OR EXISTS (SELECT 1 FROM public.commander_home_members
      WHERE group_id = p_group AND user_id = caller)) THEN
   RAISE EXCEPTION 'REPORT_UNAVAILABLE' USING ERRCODE='P0002';
 END IF;
 IF g.owner_id = caller THEN RAISE EXCEPTION 'OWN_GROUP' USING ERRCODE='22023'; END IF;
 SELECT id INTO existing FROM public.hg_reports
  WHERE reporter = caller AND group_id = p_group AND target = p_target AND resolved_at IS NULL;
 IF FOUND THEN RETURN jsonb_build_object('success', true, 'id', existing, 'duplicate', true); END IF;
 PERFORM smarter_private.hg_trust_take('report', caller);
 INSERT INTO public.hg_reports(group_id, reporter, target, topic, note)
  VALUES (p_group, caller, p_target, p_topic, clean) RETURNING id INTO created;
 RETURN jsonb_build_object('success', true, 'id', created, 'duplicate', false);
END $$;

CREATE FUNCTION public.hg_report_ops() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog, public AS $$
 SELECT jsonb_build_object(
  'listingReports', (SELECT coalesce(jsonb_agg(r ORDER BY r."createdAt"), '[]'::jsonb) FROM (
     SELECT h.id, h.group_id AS "groupId", g.name AS "groupName", h.target, h.topic, h.note, h.created_at AS "createdAt"
     FROM public.hg_reports h JOIN public.commander_home_groups g ON g.id = h.group_id
     WHERE h.resolved_at IS NULL ORDER BY h.created_at LIMIT 40) r),
  'listingReportsOpen', (SELECT count(*) FROM public.hg_reports WHERE resolved_at IS NULL),
  'listingReportTopics', (SELECT coalesce(jsonb_agg(t), '[]'::jsonb) FROM (
     SELECT topic, count(*) AS open_count FROM public.hg_reports WHERE resolved_at IS NULL GROUP BY topic ORDER BY topic) t))
$$;

CREATE FUNCTION public.hg_close_report(p_id uuid, p_admin uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, public AS $$
BEGIN
 IF p_admin IS NULL THEN RAISE EXCEPTION 'ADMIN_REQUIRED'; END IF;
 UPDATE public.hg_reports SET resolved_at = now(), resolved_by = p_admin WHERE id = p_id AND resolved_at IS NULL;
 RETURN FOUND;
END $$;

-- ───────────────────── 5b. Invitations and announcements ─────────────────────
CREATE FUNCTION smarter_private.hg_invitation_created() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, public AS $$
BEGIN
 PERFORM smarter_private.hg_trust_take('invitation', NEW.creator);
 DELETE FROM public.hg_invitations WHERE group_id = NEW.group_id AND expires_at <= clock_timestamp();
 RETURN NEW;
END $$;
CREATE TRIGGER a_hg_invitation_created BEFORE INSERT ON public.hg_invitations
 FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_invitation_created();

CREATE FUNCTION smarter_private.hg_invitation_redeemed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, public AS $$
BEGIN
 DELETE FROM public.hg_invitations WHERE group_id = NEW.group_id AND expires_at <= clock_timestamp();
 RETURN NULL;
END $$;
CREATE TRIGGER hg_invitation_redeemed AFTER UPDATE OF redeemed ON public.hg_invitations
 FOR EACH ROW WHEN (NEW.redeemed AND NOT OLD.redeemed) EXECUTE FUNCTION smarter_private.hg_invitation_redeemed();

-- commander_home_announce writes one receipt per new announcement, after its
-- replay check, so a replay never counts and a refusal rolls the send back.
CREATE FUNCTION smarter_private.hg_announcement_quota() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, public AS $$
BEGIN
 PERFORM smarter_private.hg_trust_take('announcement', NEW.sender, NEW.group_id);
 RETURN NEW;
END $$;
CREATE TRIGGER a_hg_announcement_quota BEFORE INSERT ON public.commander_home_announcement_receipts
 FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_announcement_quota();

-- ───────────────────── 7. Expiry when a night ends ─────────────────────
-- BEFORE so the address columns are cleared in the same row write: the
-- location-change notice trigger only fires when address is an UPDATE target.
CREATE FUNCTION smarter_private.hg_expire_night_details() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, public AS $$
BEGIN
 IF NEW.status IN ('completed','cancelled') AND NEW.status IS DISTINCT FROM OLD.status THEN
   NEW.address := NULL; NEW.location_notes := NULL; NEW.notes_for_attendees := NULL;
   DELETE FROM public.hg_plans WHERE game_id = NEW.id;
   DELETE FROM public.hg_seat_queue WHERE game_id = NEW.id AND state IN ('waiting','offered');
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER a_hg_expire_night_details BEFORE UPDATE OF status ON public.commander_home_games
 FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_expire_night_details();

-- ───────────────────── 6a. Closing a group ─────────────────────
-- Runs BEFORE the row changes so the cancellation notices still see an active
-- group. Upcoming games go through the normal status change (one cancellation
-- notice per player, and the expiry trigger above clears their details);
-- running nights finish normally. Photos, results and history are kept.
CREATE FUNCTION smarter_private.hg_close_group() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, public AS $$
BEGIN
 UPDATE public.commander_home_games SET status = 'cancelled', cancelled_at = now(),
   cancellation_reason = 'This Home Game Has Closed'
  WHERE group_id = NEW.id AND status IN ('draft','scheduled','confirmed');
 DELETE FROM public.commander_home_members WHERE group_id = NEW.id AND status = 'pending';
 DELETE FROM public.hg_plans p USING public.commander_home_games e WHERE e.id = p.game_id AND e.group_id = NEW.id;
 UPDATE public.hg_invitations SET revoked = true WHERE group_id = NEW.id AND NOT revoked AND NOT redeemed;
 UPDATE public.commander_home_invite_tokens SET is_active = false WHERE group_id = NEW.id AND is_active;
 RETURN NEW;
END $$;
CREATE TRIGGER a_hg_close_group BEFORE UPDATE OF is_active ON public.commander_home_groups
 FOR EACH ROW WHEN (OLD.is_active IS TRUE AND NEW.is_active IS NOT TRUE)
 EXECUTE FUNCTION smarter_private.hg_close_group();

-- ───────────────────── 6b. Deleting or closing an account ─────────────────────
ALTER TABLE public.commander_home_groups ALTER COLUMN owner_id DROP NOT NULL;
ALTER TABLE public.commander_home_groups ADD CONSTRAINT hg_owned_or_closed
 CHECK (owner_id IS NOT NULL OR is_active IS NOT TRUE);
ALTER TABLE public.commander_home_groups DROP CONSTRAINT fk_commander_home_groups_owner_id_profiles,
 ADD CONSTRAINT fk_commander_home_groups_owner_id_profiles FOREIGN KEY (owner_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.commander_home_games ALTER COLUMN host_id DROP NOT NULL;
ALTER TABLE public.commander_home_games DROP CONSTRAINT fk_commander_home_games_host_id_profiles,
 ADD CONSTRAINT fk_commander_home_games_host_id_profiles FOREIGN KEY (host_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.commander_home_members DROP CONSTRAINT commander_home_members_added_by_user_id_fkey,
 ADD CONSTRAINT commander_home_members_added_by_user_id_fkey FOREIGN KEY (added_by_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.commander_home_game_tables DROP CONSTRAINT commander_home_game_tables_created_by_fkey,
 ADD CONSTRAINT commander_home_game_tables_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.commander_home_seat_reservations DROP CONSTRAINT commander_home_seat_reservations_user_id_fkey,
 ADD CONSTRAINT commander_home_seat_reservations_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.commander_home_seat_reservations DROP CONSTRAINT commander_home_seat_reservations_claimed_by_user_id_fkey,
 ADD CONSTRAINT commander_home_seat_reservations_claimed_by_user_id_fkey FOREIGN KEY (claimed_by_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

-- Ends what the person runs: cancels the nights they host and closes the
-- groups they own (path 6a). p_forget also removes every remaining Home Games
-- reference that has no foreign key to cascade through.
CREATE FUNCTION smarter_private.hg_account_leaves(p_user uuid, p_forget boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, public AS $$
DECLARE previous_sub text := current_setting('request.jwt.claim.sub', true);
 previous_claims text := current_setting('request.jwt.claims', true);
BEGIN
 -- A system correction, not the caller's own edit: the identity guards on
 -- these tables treat a request without claims as internal.
 PERFORM set_config('request.jwt.claim.sub', '', true);
 PERFORM set_config('request.jwt.claims', '', true);
 UPDATE public.commander_home_games SET status = 'cancelled', cancelled_at = now(),
   cancellation_reason = 'The Host Is No Longer Available'
  WHERE host_id = p_user AND status IN ('draft','scheduled','confirmed','in_progress');
 IF p_forget THEN
   UPDATE public.commander_home_groups SET is_active = false, owner_id = NULL WHERE owner_id = p_user;
   UPDATE public.commander_home_games SET host_id = NULL WHERE host_id = p_user;
   UPDATE public.commander_home_members SET invited_by = NULL WHERE invited_by = p_user;
   UPDATE public.commander_home_members SET added_by_user_id = NULL WHERE added_by_user_id = p_user;
   DELETE FROM public.hg_seat_preferences WHERE user_id = p_user;
   DELETE FROM public.hg_second_table WHERE user_id = p_user;
   DELETE FROM public.hg_invitations WHERE creator = p_user;
   DELETE FROM public.hg_album_items WHERE uploader = p_user;
   DELETE FROM public.commander_home_announcement_receipts WHERE sender = p_user;
   UPDATE public.hg_help SET resolved_by = NULL WHERE resolved_by = p_user;
   UPDATE public.hg_plans SET helper = NULL WHERE helper = p_user;
   UPDATE public.hg_plans SET allowed = array_remove(allowed, p_user) WHERE p_user = ANY (allowed);
   UPDATE public.hg_private_attendance SET changed_by = NULL WHERE changed_by = p_user;
   UPDATE public.commander_home_group_share_log SET caller_uid = NULL WHERE caller_uid = p_user;
   UPDATE public.commander_home_group_view_log SET caller_uid = NULL WHERE caller_uid = p_user;
   UPDATE public.commander_home_audit_log SET target_id = NULL WHERE target_id = p_user;
 ELSE
   UPDATE public.commander_home_groups SET is_active = false WHERE owner_id = p_user AND is_active;
 END IF;
 PERFORM set_config('request.jwt.claim.sub', coalesce(previous_sub, ''), true);
 PERFORM set_config('request.jwt.claims', coalesce(previous_claims, ''), true);
END $$;

CREATE FUNCTION smarter_private.hg_profile_deleted() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, public AS $$
BEGIN
 PERFORM smarter_private.hg_account_leaves(OLD.id, true);
 RETURN OLD;
END $$;
CREATE TRIGGER a_hg_profile_leaves_home_games BEFORE DELETE ON public.profiles
 FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_profile_deleted();

CREATE FUNCTION smarter_private.hg_profile_closed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, public AS $$
BEGIN
 PERFORM smarter_private.hg_account_leaves(NEW.id, false);
 RETURN NULL;
END $$;
CREATE TRIGGER hg_closed_account_closes_home_games AFTER UPDATE OF status ON public.profiles
 FOR EACH ROW WHEN (NEW.status = 'deleted' AND OLD.status IS DISTINCT FROM 'deleted')
 EXECUTE FUNCTION smarter_private.hg_profile_closed();

-- ─────────────────────────── Grants ───────────────────────────
REVOKE ALL ON FUNCTION smarter_private.hg_terms_version(text), smarter_private.hg_has_terms(uuid,text),
 smarter_private.hg_require_host_terms(), smarter_private.hg_trust_limit(text),
 smarter_private.hg_trust_take(text,uuid,uuid), smarter_private.hg_join_guard(),
 smarter_private.hg_listing_text_rules(), smarter_private.hg_listing_text_allowances(),
 smarter_private.hg_listing_text_problem(text), smarter_private.hg_screen_group_text(),
 smarter_private.hg_invitation_created(), smarter_private.hg_invitation_redeemed(),
 smarter_private.hg_announcement_quota(), smarter_private.hg_expire_night_details(),
 smarter_private.hg_close_group(), smarter_private.hg_account_leaves(uuid,boolean),
 smarter_private.hg_profile_deleted(), smarter_private.hg_profile_closed() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.hg_accept_terms(text,integer), public.hg_report_group(uuid,text,text,text)
 FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.hg_accept_terms(text,integer), public.hg_report_group(uuid,text,text,text) TO authenticated;
REVOKE ALL ON FUNCTION public.hg_report_ops(), public.hg_close_report(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hg_report_ops(), public.hg_close_report(uuid,uuid) TO service_role;

-- ─────────────────────────── Post-apply ───────────────────────────
DO $$
BEGIN
 IF smarter_private.hg_listing_text_problem('Friendly game, no rake, bring snacks, rakeback talk welcome') IS NOT NULL
    OR smarter_private.hg_listing_text_problem('Small 5% of pot rake') IS NULL THEN
   RAISE EXCEPTION 'post-apply assertion failed: listing screen';
 END IF;
 IF (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgname IN ('a_hg_host_terms','a_hg_join_guard',
     'a_hg_screen_group_text','a_hg_invitation_created','hg_invitation_redeemed','a_hg_announcement_quota',
     'a_hg_expire_night_details','a_hg_close_group','a_hg_profile_leaves_home_games','hg_closed_account_closes_home_games')) <> 10 THEN
   RAISE EXCEPTION 'post-apply assertion failed: trust triggers';
 END IF;
 IF EXISTS (SELECT 1 FROM pg_constraint c WHERE c.contype = 'f' AND c.confdeltype IN ('a','r')
     AND c.confrelid IN ('auth.users'::regclass, 'public.profiles'::regclass)
     AND (c.conrelid::regclass::text LIKE 'commander_home\_%' OR c.conrelid::regclass::text LIKE 'hg\_%')) THEN
   RAISE EXCEPTION 'post-apply assertion failed: a Home Games foreign key still blocks account deletion';
 END IF;
END $$;

COMMIT;

-- ═══════════════════════════════════════════════════════════════════════
-- ROLLBACK
-- ═══════════════════════════════════════════════════════════════════════
-- BEGIN;
-- DROP TRIGGER a_hg_host_terms ON public.commander_home_groups;
-- DROP TRIGGER a_hg_screen_group_text ON public.commander_home_groups;
-- DROP TRIGGER a_hg_close_group ON public.commander_home_groups;
-- DROP TRIGGER a_hg_join_guard ON public.commander_home_members;
-- DROP TRIGGER a_hg_invitation_created ON public.hg_invitations;
-- DROP TRIGGER hg_invitation_redeemed ON public.hg_invitations;
-- DROP TRIGGER a_hg_announcement_quota ON public.commander_home_announcement_receipts;
-- DROP TRIGGER a_hg_expire_night_details ON public.commander_home_games;
-- DROP TRIGGER a_hg_profile_leaves_home_games ON public.profiles;
-- DROP TRIGGER hg_closed_account_closes_home_games ON public.profiles;
-- DROP FUNCTION public.hg_accept_terms(text,integer), public.hg_report_group(uuid,text,text,text),
--   public.hg_report_ops(), public.hg_close_report(uuid,uuid);
-- DROP TABLE public.hg_reports, public.hg_terms_acceptance, smarter_private.hg_trust_events;
-- (Foreign keys: restore the previous NO ACTION / RESTRICT definitions only after
--  confirming no group has a NULL owner_id and no game a NULL host_id.)
-- COMMIT;
