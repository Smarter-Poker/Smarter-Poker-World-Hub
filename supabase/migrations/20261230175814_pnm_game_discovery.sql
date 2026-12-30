-- ROLLBACK (containment without losing requests)
-- BEGIN;
-- UPDATE public.pnm_game_sources SET enabled=false;
-- REVOKE EXECUTE ON FUNCTION public.pnm_game_ingest(uuid,jsonb,int,timestamptz),public.pnm_game_resolve(uuid,uuid,text,uuid) FROM service_role;
-- COMMIT;
-- TIER: 3. Service-only registry. Imported ads never create hosts or memberships.
-- @live-proof: to_regclass('public.pnm_game_imports') IS NOT NULL
BEGIN;
SET LOCAL lock_timeout='3s';
CREATE TABLE public.pnm_game_sources (
 id uuid primary key default gen_random_uuid(), url text unique not null check (url like 'https://%'),
 format text not null check (format in ('html','text','json')), city text not null, state text not null,
 country text not null, timezone text not null, permission text not null check(length(permission) between 10 and 500),
 created_by uuid not null, created_at timestamptz not null default now(), enabled boolean not null default true,
 last_run timestamptz, accepted int, rejected int, failed boolean not null default false
);
CREATE TABLE public.pnm_game_imports (
 id uuid primary key default gen_random_uuid(), source_id uuid not null references public.pnm_game_sources(id),
 fingerprint text unique not null check(fingerprint ~ '^[a-f0-9]{64}$'),
 name text not null, city text not null, state text not null, country text not null,
 game_type text, stakes text, frequency text, starts_at timestamptz,
 first_seen_at timestamptz not null default now(), last_seen_at timestamptz not null default now(),
 expires_at timestamptz not null, status text not null default 'review' check(status in ('review','published','suppressed','claimed')),
 reviewed_by uuid, reviewed_at timestamptz, group_id uuid,
 check(status='review' or reviewed_by is not null), check((status='claimed')=(group_id is not null))
);
CREATE INDEX pnm_game_source_idx on public.pnm_game_imports(source_id);
CREATE INDEX pnm_game_visible_idx on public.pnm_game_imports(status,last_seen_at desc,id);
CREATE TABLE public.pnm_game_requests (
 id uuid primary key default gen_random_uuid(), listing_id uuid not null references public.pnm_game_imports(id),
 reporter_id uuid not null, group_id uuid, action text not null check(action in ('claim','report')),
 reason text not null check(length(reason) between 10 and 500), created_at timestamptz not null default now(),
 resolved_by uuid, resolved_at timestamptz, outcome text check(outcome in ('dismiss','suppress','claim'))
);
CREATE UNIQUE INDEX pnm_game_open_request on public.pnm_game_requests(listing_id,reporter_id,action) where resolved_at is null;
CREATE INDEX pnm_game_request_idx on public.pnm_game_requests(listing_id);
ALTER TABLE public.pnm_game_sources ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pnm_game_sources FROM PUBLIC, anon, authenticated;
GRANT SELECT,INSERT,UPDATE ON public.pnm_game_sources TO service_role;
CREATE POLICY pnm_service_only ON public.pnm_game_sources FOR ALL TO service_role USING (true) WITH CHECK (true); -- public-ok: service_role only, no client grant
ALTER TABLE public.pnm_game_imports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pnm_game_imports FROM PUBLIC, anon, authenticated;
GRANT SELECT,INSERT,UPDATE ON public.pnm_game_imports TO service_role;
CREATE POLICY pnm_service_only ON public.pnm_game_imports FOR ALL TO service_role USING (true) WITH CHECK (true); -- public-ok: service_role only, no client grant
ALTER TABLE public.pnm_game_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pnm_game_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT,INSERT,UPDATE ON public.pnm_game_requests TO service_role;
CREATE POLICY pnm_service_only ON public.pnm_game_requests FOR ALL TO service_role USING (true) WITH CHECK (true); -- public-ok: service_role only, no client grant
CREATE FUNCTION public.pnm_game_visible_request() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 PERFORM 1 FROM public.pnm_game_imports i JOIN public.pnm_game_sources s ON i.source_id=s.id
 WHERE i.id=NEW.listing_id AND i.status='published' AND i.expires_at>now() AND s.enabled FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Listing unavailable'; END IF;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.pnm_game_visible_request() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER pnm_game_request_visible BEFORE INSERT ON public.pnm_game_requests
 FOR EACH ROW EXECUTE FUNCTION public.pnm_game_visible_request();
CREATE TRIGGER pnm_game_request_staff AFTER INSERT ON public.pnm_game_requests
 FOR EACH ROW EXECUTE FUNCTION public.fn_tell_staff_about_report();

-- A successful feed refresh is one transaction. Missing entries disappear.
-- An unchanged recurring ad cannot extend its own lifetime.
CREATE FUNCTION public.pnm_game_ingest(p_source uuid, p_games jsonb, p_rejected int, p_started timestamptz)
RETURNS int LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $fn$
DECLARE s public.pnm_game_sources; n int;
BEGIN
 SELECT * INTO STRICT s FROM public.pnm_game_sources WHERE id=p_source AND enabled FOR UPDATE;
 IF s.last_run >= p_started OR jsonb_typeof(p_games) IS DISTINCT FROM 'array' OR jsonb_array_length(p_games)>200 THEN
  RAISE EXCEPTION 'Invalid or superseded batch';
 END IF;
 UPDATE public.pnm_game_imports SET expires_at=least(expires_at,now()) WHERE source_id=s.id AND status IN ('published','review')
 AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_games) g WHERE g->>'fingerprint'=fingerprint );
 -- A material change invalidates publication, never a removal or ownership decision.
 UPDATE public.pnm_game_imports i SET status='review',reviewed_at=null,reviewed_by=null,
  stakes=g.stakes,frequency=g.frequency,starts_at=g.starts_at,expires_at=least(g.starts_at,now()+interval '30 days')
 FROM jsonb_to_recordset(p_games) g(fingerprint text,stakes text,frequency text,starts_at timestamptz)
 WHERE i.source_id=s.id AND i.status IN ('published','review') AND i.fingerprint=g.fingerprint
 AND (i.stakes,i.frequency,i.starts_at) IS DISTINCT FROM (g.stakes,g.frequency,g.starts_at);
 INSERT INTO public.pnm_game_imports AS old(source_id,fingerprint,name,city,state,country,game_type,stakes,frequency,starts_at,expires_at)
 SELECT s.id,g.fingerprint,g.name,s.city,s.state,s.country,g.game_type,g.stakes,g.frequency,g.starts_at,least(g.starts_at,now()+interval '30 days')
 FROM jsonb_to_recordset(p_games) g(fingerprint text,name text,game_type text,stakes text,frequency text,starts_at timestamptz)
 ON CONFLICT(fingerprint) DO UPDATE SET last_seen_at=now()
 WHERE old.source_id=s.id AND old.status IN ('published','review') AND old.expires_at>now()
 AND (old.name,old.game_type,old.stakes,old.frequency,old.starts_at) IS NOT DISTINCT FROM
 (excluded.name,excluded.game_type,excluded.stakes,excluded.frequency,excluded.starts_at);
 GET DIAGNOSTICS n = ROW_COUNT;
 UPDATE public.pnm_game_sources SET last_run=now(),accepted=n,rejected=p_rejected+jsonb_array_length(p_games)-n,failed=false WHERE id=s.id;
 RETURN n;
END $fn$;
CREATE FUNCTION public.pnm_game_resolve(p_request uuid,p_admin uuid,p_outcome text,p_group uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $fn$
DECLARE r public.pnm_game_requests;
BEGIN
 SELECT * INTO STRICT r FROM public.pnm_game_requests WHERE id=p_request AND resolved_at IS NULL FOR UPDATE;
 IF p_outcome='claim' THEN
  IF r.action<>'claim' OR (r.group_id IS NOT NULL AND r.group_id IS DISTINCT FROM p_group) OR NOT EXISTS(SELECT 1 FROM public.commander_home_groups WHERE id=p_group AND owner_id=r.reporter_id FOR SHARE) THEN
   RAISE EXCEPTION 'Claim requires verified group ownership';
  END IF;
  UPDATE public.pnm_game_imports SET status='claimed',group_id=p_group,reviewed_at=now(),reviewed_by=p_admin WHERE id=r.listing_id AND status='published';
  IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable'; END IF;
 ELSIF p_outcome='suppress' THEN
  UPDATE public.pnm_game_imports SET status='suppressed',reviewed_at=now(),reviewed_by=p_admin WHERE id=r.listing_id AND status IN ('published','review');
  IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable'; END IF;
 ELSIF p_outcome IS DISTINCT FROM 'dismiss' THEN RAISE EXCEPTION 'Invalid resolution';
 END IF;
 UPDATE public.pnm_game_requests SET resolved_by=p_admin,resolved_at=now(),outcome=p_outcome WHERE id=r.id;
END $fn$;
REVOKE ALL ON FUNCTION public.pnm_game_ingest(uuid,jsonb,int,timestamptz),public.pnm_game_resolve(uuid,uuid,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pnm_game_ingest(uuid,jsonb,int,timestamptz),public.pnm_game_resolve(uuid,uuid,text,uuid) TO service_role;
DO $post$
BEGIN
 IF (SELECT count(*) FROM pg_class WHERE relnamespace='public'::regnamespace AND relname IN ('pnm_game_sources','pnm_game_imports','pnm_game_requests') AND relrowsecurity AND NOT has_table_privilege('anon',oid,'SELECT') AND NOT has_table_privilege('authenticated',oid,'SELECT'))<>3 THEN
 RAISE EXCEPTION 'Private discovery relations required';
 END IF;
END $post$;
COMMIT;
