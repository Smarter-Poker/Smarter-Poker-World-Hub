-- TIER: 3. Nine new service-only tables, eleven new functions, two triggers, three new columns and a wider list of tap kinds. No existing row changes.
-- @live-proof: to_regclass('public.pnm_game_nightly') IS NOT NULL
--
-- Why. 2027-01-01: the nightly job began to change times, addresses and listings by itself, and a
-- bad night could only be repaired by hand. One league's page could stop answering while the total
-- still looked healthy. A league's own "No Game On Christmas Day" had nowhere to be kept. A player
-- could be reminded of a saved game and never told of a new one near them, nobody could say how a
-- night went, and a search that found nothing left no trace of where players want a game.
-- That night the job moved one start by six hours, and nobody could say which game it was.
--
-- ROLLBACK:
-- BEGIN;
-- DROP FUNCTION public.pnm_game_nightly_begin(date), public.pnm_game_nightly_finish(date), public.pnm_game_nightly_undo(date), public.pnm_game_facts(uuid), public.pnm_game_gap(text, text), public.pnm_game_scorecard(), public.pnm_game_nightly_changes(date), public.pnm_game_nightly_close(date, date), public.pnm_game_nightly_alone();
-- DROP TABLE public.pnm_game_nightly, public.pnm_league_reads, public.pnm_game_closures, public.pnm_game_area_alerts, public.pnm_game_visits, public.pnm_game_gaps, public.pnm_game_start_hints, public.pnm_game_going, public.pnm_game_player_settings;
-- DROP FUNCTION public.pnm_game_photo_tells_staff();
-- DROP TRIGGER pnm_game_first_published ON public.pnm_game_imports; DROP FUNCTION public.pnm_game_first_published(); ALTER TABLE public.pnm_game_imports DROP COLUMN published_at;
-- ALTER TABLE public.pnm_game_saves DROP COLUMN asked_on;
-- DELETE FROM public.pnm_game_taps WHERE kind IN ('view','share','calendar','arena');
-- ALTER TABLE public.pnm_game_taps DROP CONSTRAINT pnm_game_taps_kind_check, ADD CONSTRAINT pnm_game_taps_kind_check CHECK (kind IN ('call','email','page','directions'));
-- COMMIT;
BEGIN;
SET LOCAL lock_timeout='3s';
DO $pre$
BEGIN
 IF to_regclass('public.pnm_game_nightly') IS NOT NULL OR to_regprocedure('public.pnm_game_nightly_begin(date)') IS NOT NULL
  OR to_regprocedure('public.pnm_game_nightly_finish(date)') IS NOT NULL OR to_regprocedure('public.pnm_game_nightly_undo(date)') IS NOT NULL
  OR to_regprocedure('public.pnm_game_facts(uuid)') IS NOT NULL OR to_regprocedure('public.pnm_game_gap(text,text)') IS NOT NULL
  OR to_regprocedure('public.pnm_game_scorecard()') IS NOT NULL OR to_regprocedure('public.pnm_game_photo_tells_staff()') IS NOT NULL
  OR to_regprocedure('public.pnm_game_nightly_changes(date)') IS NOT NULL OR to_regclass('public.pnm_game_going') IS NOT NULL
 THEN RAISE EXCEPTION 'Already installed'; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.pnm_game_taps'::regclass AND conname='pnm_game_taps_kind_check')
 THEN RAISE EXCEPTION 'The tap kinds are not where this file expects them'; END IF;
END $pre$;

-- What each listing said before and after one night's job. Kept fourteen days.
CREATE TABLE public.pnm_game_nightly (
 day date NOT NULL,
 listing_id uuid NOT NULL REFERENCES public.pnm_game_imports(id) ON DELETE CASCADE,
 before jsonb,
 after jsonb,
 undone_at timestamptz,
 begun_at timestamptz NOT NULL DEFAULT now(),
 cut_off boolean NOT NULL DEFAULT false,
 PRIMARY KEY (day, listing_id)
);
CREATE INDEX pnm_game_nightly_listing_idx ON public.pnm_game_nightly(listing_id);
-- The last time each league's own page was read from end to end.
CREATE TABLE public.pnm_league_reads (
 organizer text PRIMARY KEY CHECK (length(organizer) BETWEEN 3 AND 80),
 read_at timestamptz,
 tried_at timestamptz NOT NULL DEFAULT now(),
 nights integer NOT NULL DEFAULT 0 CHECK (nights >= 0),
 failing_since timestamptz
);
-- A date a league says a night is off.
CREATE TABLE public.pnm_game_closures (
 listing_id uuid NOT NULL REFERENCES public.pnm_game_imports(id) ON DELETE CASCADE,
 off_on date NOT NULL,
 seen_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (listing_id, off_on)
);
-- One town a player wants to hear about.
CREATE TABLE public.pnm_game_area_alerts (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 state text NOT NULL CHECK (state ~ '^[A-Z]{2}$'),
 city text NOT NULL CHECK (length(city) BETWEEN 1 AND 60),
 lat double precision NOT NULL CHECK (lat BETWEEN 17 AND 72),
 lng double precision NOT NULL CHECK (lng BETWEEN -180 AND -64),
 told_through timestamptz NOT NULL DEFAULT now(),
 new_games boolean NOT NULL DEFAULT true,
 weekly boolean NOT NULL DEFAULT false,
 weekly_on date,
 created_at timestamptz NOT NULL DEFAULT now()
);
-- How a night went. Every answer is a choice, so nothing a player types is ever shown.
CREATE TABLE public.pnm_game_visits (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 listing_id uuid NOT NULL REFERENCES public.pnm_game_imports(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 went_on date NOT NULL,
 table_count smallint CHECK (table_count BETWEEN 1 AND 30),
 prize text CHECK (prize IN ('points','gift','food','seat','cash','none')),
 again boolean,
 photo_url text CHECK (photo_url ~ '^https://' AND length(photo_url) <= 500),
 photo_status text NOT NULL DEFAULT 'none' CHECK (photo_status IN ('none','review','shown','hidden')),
 photo_reviewed_by uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (listing_id, user_id, went_on),
 CHECK ((photo_url IS NULL) = (photo_status = 'none'))
);
CREATE INDEX pnm_game_visits_user_idx ON public.pnm_game_visits(user_id);
CREATE INDEX pnm_game_visits_review_idx ON public.pnm_game_visits(created_at) WHERE photo_status = 'review';
-- Searches that found no game, counted by town. Who searched is never written.
CREATE TABLE public.pnm_game_gaps (
 day date NOT NULL,
 state text NOT NULL CHECK (state ~ '^[A-Z]{2}$'),
 city text NOT NULL DEFAULT '' CHECK (length(city) <= 60),
 searches integer NOT NULL DEFAULT 1 CHECK (searches > 0),
 PRIMARY KEY (day, state, city)
);
-- A start that moved by more than ninety minutes waits here until a second night's page says the same.
-- One that staff put back is kept with no end date, and is never believed again.
CREATE TABLE public.pnm_game_start_hints (
 listing_id uuid NOT NULL REFERENCES public.pnm_game_imports(id) ON DELETE CASCADE,
 start text NOT NULL CHECK (start ~ '^[0-9]{1,2}:[0-9]{2} [AP]M$'),
 first_seen date NOT NULL,
 PRIMARY KEY (listing_id, start)
);
-- Players who say they are going to one night. Only the number is ever shown.
CREATE TABLE public.pnm_game_going (
 listing_id uuid NOT NULL REFERENCES public.pnm_game_imports(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 on_date date NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (listing_id, user_id)
);
CREATE INDEX pnm_game_going_user_idx ON public.pnm_game_going(user_id);
-- One off switch for each message about saved games. No row means both are on.
CREATE TABLE public.pnm_game_player_settings (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 remind boolean NOT NULL DEFAULT true,
 ask_after boolean NOT NULL DEFAULT true
);
-- When players could first see a game. A game can wait for weeks before a person approves it, so the day it was
-- found says nothing about whether it is new to them. Everything listed today counts as known.
ALTER TABLE public.pnm_game_imports ADD COLUMN published_at timestamptz DEFAULT now();
ALTER TABLE public.pnm_game_imports ALTER COLUMN published_at DROP DEFAULT;
UPDATE public.pnm_game_imports SET published_at = NULL WHERE status = 'review';
CREATE FUNCTION public.pnm_game_first_published() RETURNS trigger
LANGUAGE plpgsql SET search_path TO '' AS $fn$
BEGIN
 IF NEW.status = 'published' AND NEW.published_at IS NULL THEN NEW.published_at := now(); END IF;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.pnm_game_first_published() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER pnm_game_first_published BEFORE INSERT OR UPDATE OF status ON public.pnm_game_imports FOR EACH ROW EXECUTE FUNCTION public.pnm_game_first_published();
ALTER TABLE public.pnm_game_saves ADD COLUMN asked_on date;
ALTER TABLE public.pnm_game_taps DROP CONSTRAINT pnm_game_taps_kind_check,
 ADD CONSTRAINT pnm_game_taps_kind_check CHECK (kind IN ('call','email','page','directions','view','share','calendar','arena'));

ALTER TABLE public.pnm_game_nightly ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pnm_league_reads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pnm_game_closures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pnm_game_area_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pnm_game_visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pnm_game_gaps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pnm_game_start_hints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pnm_game_going ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pnm_game_player_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pnm_game_nightly, public.pnm_league_reads, public.pnm_game_closures, public.pnm_game_area_alerts, public.pnm_game_visits, public.pnm_game_gaps, public.pnm_game_start_hints, public.pnm_game_going, public.pnm_game_player_settings FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pnm_game_nightly, public.pnm_league_reads, public.pnm_game_closures, public.pnm_game_area_alerts, public.pnm_game_visits, public.pnm_game_gaps, public.pnm_game_start_hints, public.pnm_game_going, public.pnm_game_player_settings TO service_role;
CREATE POLICY pnm_service_only ON public.pnm_game_nightly FOR ALL TO service_role USING (true) WITH CHECK (true); -- public-ok: service_role only, no client grant
CREATE POLICY pnm_service_only ON public.pnm_league_reads FOR ALL TO service_role USING (true) WITH CHECK (true); -- public-ok: service_role only, no client grant
CREATE POLICY pnm_service_only ON public.pnm_game_closures FOR ALL TO service_role USING (true) WITH CHECK (true); -- public-ok: service_role only, no client grant
CREATE POLICY pnm_service_only ON public.pnm_game_area_alerts FOR ALL TO service_role USING (true) WITH CHECK (true); -- public-ok: service_role only, no client grant
CREATE POLICY pnm_service_only ON public.pnm_game_visits FOR ALL TO service_role USING (true) WITH CHECK (true); -- public-ok: service_role only, no client grant
CREATE POLICY pnm_service_only ON public.pnm_game_gaps FOR ALL TO service_role USING (true) WITH CHECK (true); -- public-ok: service_role only, no client grant
CREATE POLICY pnm_service_only ON public.pnm_game_start_hints FOR ALL TO service_role USING (true) WITH CHECK (true); -- public-ok: service_role only, no client grant
CREATE POLICY pnm_service_only ON public.pnm_game_going FOR ALL TO service_role USING (true) WITH CHECK (true); -- public-ok: service_role only, no client grant
CREATE POLICY pnm_service_only ON public.pnm_game_player_settings FOR ALL TO service_role USING (true) WITH CHECK (true); -- public-ok: service_role only, no client grant

-- Everything the nightly job may change on one listing. Times are written in one zone so two reads compare.
CREATE FUNCTION public.pnm_game_facts(p_listing uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path TO '' SET timezone TO 'UTC' AS $fn$
 SELECT jsonb_build_object('name', i.name, 'status', i.status, 'expires_at', i.expires_at, 'last_seen_at', i.last_seen_at,
  'phone', c.phone, 'email', c.email, 'other_phone', c.other_phone, 'address', c.address, 'lat', c.lat, 'lng', c.lng)
 FROM public.pnm_game_imports i LEFT JOIN public.pnm_game_contacts c ON c.listing_id = i.id WHERE i.id = p_listing;
$fn$;

-- One run at a time. The job's own limit is five minutes, so a run older than six has died.
CREATE FUNCTION public.pnm_game_nightly_alone() RETURNS void
LANGUAGE plpgsql SET search_path TO '' AS $fn$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('pnm_game_nightly', 0));
 IF EXISTS (SELECT 1 FROM public.pnm_game_nightly WHERE after IS NULL AND undone_at IS NULL AND begun_at > now() - interval '6 minutes')
 THEN RAISE EXCEPTION 'The Nightly Job Is Still Running. Try Again In A Few Minutes'; END IF;
END $fn$;

-- A run that was cut off never wrote its last words or what it added. This writes them as they stand: games first
-- seen within ten minutes of its start are its own. The next run does this first, so later work is never taken for it.
-- The job never writes a phone or an email, and only a person's yes or no has a date: those are somebody else's.
CREATE FUNCTION public.pnm_game_nightly_close(p_from date, p_to date) RETURNS void
LANGUAGE plpgsql SET search_path TO '' SET timezone TO 'UTC' AS $fn$
BEGIN
 INSERT INTO public.pnm_game_nightly(day, listing_id, begun_at)
 SELECT DISTINCT ON (d.day, i.id) d.day, i.id, d.began FROM (SELECT DISTINCT day, begun_at AS began FROM public.pnm_game_nightly WHERE day BETWEEN p_from AND p_to AND after IS NULL AND undone_at IS NULL) d
 JOIN public.pnm_game_imports i ON i.first_seen_at BETWEEN d.began AND d.began + interval '10 minutes' AND i.status IN ('published','review')
 ORDER BY d.day, i.id, d.began ON CONFLICT (day, listing_id) DO NOTHING;
 DELETE FROM public.pnm_game_nightly n USING public.pnm_game_imports i
 WHERE i.id = n.listing_id AND n.day BETWEEN p_from AND p_to AND n.after IS NULL AND n.undone_at IS NULL AND n.before IS NULL AND i.reviewed_at >= n.begun_at;
 UPDATE public.pnm_game_nightly n SET cut_off = true, after = f.facts,
  before = n.before || jsonb_build_object('phone', f.facts -> 'phone', 'email', f.facts -> 'email') || CASE WHEN f.reviewed_at >= n.begun_at THEN jsonb_build_object('status', f.facts -> 'status') ELSE '{}'::jsonb END
 FROM (SELECT i.id, i.reviewed_at, public.pnm_game_facts(i.id) AS facts FROM public.pnm_game_imports i) f
 WHERE f.id = n.listing_id AND n.day BETWEEN p_from AND p_to AND n.after IS NULL AND n.undone_at IS NULL;
 DELETE FROM public.pnm_game_nightly WHERE day BETWEEN p_from AND p_to AND cut_off AND before = after;
END $fn$;

-- Before the job: what every listing says now. A second run on one day keeps the first run's words, unless that run was
-- undone, and takes what a person changed between the two as theirs.
CREATE FUNCTION public.pnm_game_nightly_begin(p_day date) RETURNS integer
LANGUAGE plpgsql SET search_path TO '' SET timezone TO 'UTC' AS $fn$
DECLARE n integer;
BEGIN
 PERFORM public.pnm_game_nightly_alone();
 DELETE FROM public.pnm_game_nightly WHERE day < p_day - 14;
 PERFORM public.pnm_game_nightly_close(p_day - 14, p_day);
 DELETE FROM public.pnm_game_nightly b WHERE b.day = p_day AND (b.undone_at IS NOT NULL
  OR (b.before IS NULL AND public.pnm_game_facts(b.listing_id) -> 'status' IS DISTINCT FROM b.after -> 'status'));
 UPDATE public.pnm_game_nightly b SET after = NULL, cut_off = false, begun_at = now(),
  before = b.before || COALESCE((SELECT jsonb_object_agg(k.key, k.value) FROM jsonb_each(public.pnm_game_facts(b.listing_id)) AS k WHERE k.value IS DISTINCT FROM b.after -> k.key), '{}'::jsonb)
 WHERE b.day = p_day;
 INSERT INTO public.pnm_game_nightly(day, listing_id, before)
 SELECT p_day, i.id, public.pnm_game_facts(i.id) FROM public.pnm_game_imports i WHERE i.status IN ('published','review')
 ON CONFLICT (day, listing_id) DO NOTHING;
 GET DIAGNOSTICS n = ROW_COUNT;
 RETURN n;
END $fn$;

-- After the job: what each listing says now. A listing nobody changed leaves no row.
CREATE FUNCTION public.pnm_game_nightly_finish(p_day date) RETURNS integer
LANGUAGE plpgsql SET search_path TO '' SET timezone TO 'UTC' AS $fn$
DECLARE n integer; v_began timestamptz;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('pnm_game_nightly', 0));
 SELECT min(begun_at) INTO v_began FROM public.pnm_game_nightly WHERE day = p_day AND after IS NULL AND undone_at IS NULL;
 IF v_began IS NULL THEN RAISE EXCEPTION 'This night was never begun'; END IF;
 UPDATE public.pnm_game_nightly SET after = public.pnm_game_facts(listing_id) WHERE day = p_day AND after IS NULL AND undone_at IS NULL;
 -- Added tonight: it has no before, and it was first seen since the job began.
 INSERT INTO public.pnm_game_nightly(day, listing_id, after, begun_at)
 SELECT p_day, i.id, public.pnm_game_facts(i.id), v_began FROM public.pnm_game_imports i
 WHERE i.status IN ('published','review') AND i.first_seen_at >= v_began ON CONFLICT (day, listing_id) DO NOTHING;
 DELETE FROM public.pnm_game_nightly WHERE day = p_day AND before = after;
 SELECT count(*) INTO n FROM public.pnm_game_nightly WHERE day = p_day;
 RETURN n;
END $fn$;

-- Puts one night back. Only a word the job itself wrote, and that nobody has changed since, is
-- put back. A start that is put back is
-- remembered, or the same page would move it again the next night. A listing the job added goes out of sight for a person
-- to look at; none is deleted. A date that run called off is open again until a page says so once more.
CREATE FUNCTION public.pnm_game_nightly_undo(p_day date) RETURNS jsonb
LANGUAGE plpgsql SET search_path TO '' SET timezone TO 'UTC' AS $fn$
DECLARE r record; v_now jsonb; v_old jsonb; v_start text; v_began timestamptz; n_back integer := 0; n_hidden integer := 0; n_kept integer := 0;
BEGIN
 PERFORM public.pnm_game_nightly_alone();
 PERFORM public.pnm_game_nightly_close(p_day, p_day);
 SELECT min(begun_at) INTO v_began FROM public.pnm_game_nightly WHERE day = p_day AND undone_at IS NULL;
 DELETE FROM public.pnm_game_closures WHERE seen_at BETWEEN v_began AND v_began + interval '10 minutes';
 FOR r IN SELECT day, listing_id, before, after FROM public.pnm_game_nightly WHERE day = p_day AND undone_at IS NULL ORDER BY listing_id FOR UPDATE LOOP
  PERFORM 1 FROM public.pnm_game_imports WHERE id = r.listing_id FOR UPDATE;
  v_now := public.pnm_game_facts(r.listing_id);
  IF v_now ->> 'status' NOT IN ('published','review') THEN n_kept := n_kept + 1; CONTINUE; END IF;
  IF r.before IS NULL THEN
   IF v_now ->> 'status' = r.after ->> 'status' THEN
    -- The date says a person has looked, so the job never publishes it again by itself.
    UPDATE public.pnm_game_imports SET status = 'review', reviewed_by = NULL, reviewed_at = now() WHERE id = r.listing_id;
    n_hidden := n_hidden + 1;
   ELSE n_kept := n_kept + 1; END IF;
  ELSE
   SELECT jsonb_object_agg(k.key, r.before -> k.key) INTO v_old FROM jsonb_object_keys(r.before) AS k(key)
    WHERE r.before -> k.key IS DISTINCT FROM r.after -> k.key AND v_now -> k.key = r.after -> k.key;
   -- A pin belongs to its street: the three go back together or not at all.
   IF v_now -> 'address' IS DISTINCT FROM r.after -> 'address' OR v_now -> 'lat' IS DISTINCT FROM r.after -> 'lat' OR v_now -> 'lng' IS DISTINCT FROM r.after -> 'lng' THEN v_old := v_old - 'address' - 'lat' - 'lng'; END IF;
   IF v_old IS NULL OR v_old = '{}'::jsonb THEN
    IF r.before IS DISTINCT FROM r.after THEN n_kept := n_kept + 1; END IF;
    CONTINUE;
   END IF;
   v_start := substring(v_now ->> 'name' FROM '([0-9]{1,2}:[0-9]{2} [AP]M)$');
   IF v_old ? 'name' AND v_start IS NOT NULL THEN
    INSERT INTO public.pnm_game_start_hints(listing_id, start, first_seen) VALUES (r.listing_id, v_start, 'infinity')
    ON CONFLICT (listing_id, start) DO UPDATE SET first_seen = EXCLUDED.first_seen;
   END IF;
   v_now := v_now || v_old;
   UPDATE public.pnm_game_imports SET name = v_now ->> 'name', expires_at = (v_now ->> 'expires_at')::timestamptz, last_seen_at = (v_now ->> 'last_seen_at')::timestamptz,
    -- A published game names who put it there. One without a name stays where it is.
    status = CASE WHEN v_now ->> 'status' = 'published' AND reviewed_by IS NULL THEN status ELSE v_now ->> 'status' END,
    reviewed_at = CASE WHEN status = 'published' AND v_now ->> 'status' = 'review' THEN now() ELSE reviewed_at END WHERE id = r.listing_id;
   UPDATE public.pnm_game_contacts SET phone = v_now ->> 'phone', email = v_now ->> 'email', other_phone = v_now ->> 'other_phone', address = v_now ->> 'address',
    lat = (v_now ->> 'lat')::double precision, lng = (v_now ->> 'lng')::double precision WHERE listing_id = r.listing_id;
   n_back := n_back + 1;
  END IF;
  UPDATE public.pnm_game_nightly SET undone_at = now() WHERE day = p_day AND listing_id = r.listing_id;
 END LOOP;
 RETURN jsonb_build_object('put_back', n_back, 'hidden', n_hidden, 'kept', n_kept);
END $fn$;

-- What one night changed, game by game, in words staff can read. A game that was only seen again is not a change.
CREATE FUNCTION public.pnm_game_nightly_changes(p_day date) RETURNS jsonb
LANGUAGE sql STABLE SET search_path TO '' AS $fn$
 SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.listing_id, 'name', c.name, 'city', c.city, 'state', c.state, 'added', c.added, 'undone', c.undone, 'changed', c.changed) ORDER BY c.added, c.name), '[]'::jsonb)
 FROM (
  SELECT n.listing_id, i.city, i.state, COALESCE(n.before ->> 'name', n.after ->> 'name') AS name, n.before IS NULL AS added, n.undone_at IS NOT NULL AS undone,
   (SELECT jsonb_object_agg(k.key, jsonb_build_array(n.before -> k.key, n.after -> k.key)) FROM unnest(ARRAY['name','status','phone','email','other_phone','address']) AS k(key)
     WHERE n.before IS NOT NULL AND n.before -> k.key IS DISTINCT FROM n.after -> k.key) AS changed
  FROM (SELECT listing_id, before, undone_at, COALESCE(after, public.pnm_game_facts(listing_id)) AS after FROM public.pnm_game_nightly WHERE day = p_day) n JOIN public.pnm_game_imports i ON i.id = n.listing_id
 ) c WHERE c.added OR c.changed IS NOT NULL;
$fn$;

CREATE FUNCTION public.pnm_game_gap(p_state text, p_city text) RETURNS void
LANGUAGE sql SET search_path TO '' AS $fn$
 INSERT INTO public.pnm_game_gaps AS g (day, state, city) VALUES ((now() AT TIME ZONE 'America/Chicago')::date, p_state, initcap(btrim(p_city)))
 ON CONFLICT (day, state, city) DO UPDATE SET searches = g.searches + 1;
$fn$;

-- Eight weeks of use, by week and by town, for the staff page.
CREATE FUNCTION public.pnm_game_scorecard() RETURNS jsonb
LANGUAGE sql STABLE SET search_path TO '' SET timezone TO 'America/Chicago' AS $fn$
 WITH span AS (SELECT (date_trunc('week', now()) - interval '7 weeks')::date AS since),
 weeks AS (SELECT generate_series((SELECT since FROM span), now(), interval '1 week')::date AS week),
 used AS (
  SELECT date_trunc('week', t.day)::date AS week, t.kind, sum(t.taps) AS n FROM public.pnm_game_taps t, span WHERE t.day >= span.since GROUP BY 1, 2
  UNION ALL SELECT date_trunc('week', s.saved_at)::date, 'save', count(*) FROM public.pnm_game_saves s, span WHERE s.saved_at >= span.since GROUP BY 1
  UNION ALL SELECT date_trunc('week', v.voted_at)::date, 'vote', count(*) FROM public.pnm_game_votes v, span WHERE v.voted_at >= span.since GROUP BY 1
  UNION ALL SELECT date_trunc('week', w.created_at)::date, 'visit', count(*) FROM public.pnm_game_visits w, span WHERE w.created_at >= span.since GROUP BY 1
  UNION ALL SELECT date_trunc('week', a.created_at)::date, 'alert', count(*) FROM public.pnm_game_area_alerts a, span WHERE a.created_at >= span.since GROUP BY 1
  UNION ALL SELECT date_trunc('week', g.day)::date, 'gap', sum(g.searches) FROM public.pnm_game_gaps g, span WHERE g.day >= span.since GROUP BY 1
 ), towns AS (
  SELECT i.city, i.state, sum(t.taps) FILTER (WHERE t.kind = 'view') AS views, sum(t.taps) FILTER (WHERE t.kind IN ('call','email','directions','page')) AS reached
  FROM public.pnm_game_taps t JOIN public.pnm_game_imports i ON i.id = t.listing_id WHERE t.day > now()::date - 28 GROUP BY 1, 2 ORDER BY sum(t.taps) DESC, 2, 1 LIMIT 15
 ), gaps AS (
  SELECT g.city, g.state, sum(g.searches) AS searches FROM public.pnm_game_gaps g WHERE g.day > now()::date - 28 GROUP BY 1, 2 ORDER BY 3 DESC, 2, 1 LIMIT 15
 )
 SELECT jsonb_build_object(
  'weeks', (SELECT jsonb_agg(jsonb_build_object('week', w.week, 'used', COALESCE((SELECT jsonb_object_agg(u.kind, u.n) FROM used u WHERE u.week = w.week), '{}'::jsonb)) ORDER BY w.week DESC) FROM weeks w),
  'towns', COALESCE((SELECT jsonb_agg(to_jsonb(towns)) FROM towns), '[]'::jsonb),
  'gaps', COALESCE((SELECT jsonb_agg(to_jsonb(gaps)) FROM gaps), '[]'::jsonb),
  'leagues', COALESCE((SELECT jsonb_agg(to_jsonb(l) ORDER BY l.failing_since NULLS LAST, l.organizer) FROM public.pnm_league_reads l), '[]'::jsonb),
  'nightly', COALESCE((SELECT jsonb_agg(to_jsonb(d) ORDER BY d.day DESC) FROM (SELECT day, bool_or(after IS NULL OR cut_off) AS cut_off, count(*) FILTER (WHERE before IS NULL) AS added, count(*) FILTER (WHERE before IS NOT NULL) AS changed,
    count(*) FILTER (WHERE before ->> 'name' IS DISTINCT FROM after ->> 'name' AND before IS NOT NULL AND after IS NOT NULL) AS renamed, max(undone_at) AS undone_at FROM public.pnm_game_nightly GROUP BY day) d), '[]'::jsonb));
$fn$;

-- A photo waits for a yes, so whoever gives it is told: one notice an hour at most, the same one room photos use.
CREATE FUNCTION public.pnm_game_photo_tells_staff() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE cfg public.bug_report_routing%ROWTYPE; v_game text;
BEGIN
 IF EXISTS (SELECT 1 FROM auth.users u WHERE u.id = NEW.user_id AND u.email LIKE '%@probe.smarter.poker') THEN RETURN NULL; END IF;
 SELECT * INTO cfg FROM public.bug_report_routing WHERE id;
 IF cfg.recipient_user_id IS NULL OR EXISTS (SELECT 1 FROM public.push_outbox o WHERE o.tag = 'venue_photo_waiting' AND o.recipient_user_id = cfg.recipient_user_id AND o.created_at > now() - interval '1 hour') THEN RETURN NULL; END IF;
 SELECT i.name INTO v_game FROM public.pnm_game_imports i WHERE i.id = NEW.listing_id;
 INSERT INTO public.push_outbox(recipient_user_id, title, body, url, event, tag, status, related_entity_id)
 VALUES (cfg.recipient_user_id, 'A Poker Night Photo Is Waiting', left('A Player Added A Photo Of ' || COALESCE(v_game, 'A Poker Night') || '. Approve It Or Turn It Down.', 300), '/admin/venue-reports#photos', 'bug_report', 'venue_photo_waiting', 'pending', NEW.id);
 RETURN NULL;
EXCEPTION WHEN OTHERS THEN
 RAISE WARNING 'game photo % not announced: %', NEW.id, SQLERRM; RETURN NULL;
END $fn$;
REVOKE ALL ON FUNCTION public.pnm_game_photo_tells_staff() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER pnm_game_photo_tells_staff AFTER UPDATE OF photo_url ON public.pnm_game_visits FOR EACH ROW WHEN (NEW.photo_status = 'review') EXECUTE FUNCTION public.pnm_game_photo_tells_staff();

REVOKE ALL ON FUNCTION public.pnm_game_facts(uuid), public.pnm_game_nightly_begin(date), public.pnm_game_nightly_finish(date), public.pnm_game_nightly_undo(date), public.pnm_game_gap(text, text), public.pnm_game_scorecard(), public.pnm_game_nightly_changes(date), public.pnm_game_nightly_close(date, date), public.pnm_game_nightly_alone() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pnm_game_facts(uuid), public.pnm_game_nightly_begin(date), public.pnm_game_nightly_finish(date), public.pnm_game_nightly_undo(date), public.pnm_game_gap(text, text), public.pnm_game_scorecard(), public.pnm_game_nightly_changes(date), public.pnm_game_nightly_close(date, date), public.pnm_game_nightly_alone() TO service_role;

DO $post$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['pnm_game_nightly','pnm_league_reads','pnm_game_closures','pnm_game_area_alerts','pnm_game_visits','pnm_game_gaps','pnm_game_start_hints','pnm_game_going','pnm_game_player_settings'] LOOP
  IF has_table_privilege('anon', 'public.' || t, 'SELECT') OR has_table_privilege('authenticated', 'public.' || t, 'SELECT')
   OR NOT has_table_privilege('service_role', 'public.' || t, 'INSERT') OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = ('public.' || t)::regclass)
  THEN RAISE EXCEPTION '% is not service only', t; END IF;
 END LOOP;
 IF has_function_privilege('authenticated', 'public.pnm_game_nightly_undo(date)', 'EXECUTE') THEN RAISE EXCEPTION 'undo is not service only'; END IF;
END $post$;
COMMIT;
