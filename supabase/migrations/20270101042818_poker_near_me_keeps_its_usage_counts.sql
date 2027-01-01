-- 20270101042818_poker_near_me_keeps_its_usage_counts.sql
-- TIER: 3. AUTHOR: Poker Near Me (claude). Applied to production 2026-12-31.
-- AFFECTS: new table public.pnm_usage_daily; new functions
-- public.pnm_count_usage(text,text,text,boolean) and public.pnm_usage_report(integer).
-- IRREVERSIBLE: no. Roll back with DROP FUNCTION on both and DROP TABLE.
--
-- WHY: Poker Near Me sent an event for every search, call and directions tap, and the
-- route wrote it to a log that is gone within days. Nobody could say which pages and
-- buttons players use. One number per day, page or button and device is kept. There is
-- no person, place, address or search text in it.
SET LOCAL lock_timeout='3s';
CREATE TABLE public.pnm_usage_daily(
 day date NOT NULL,
 event text NOT NULL CHECK(event ~ '^[a-z_]{3,40}$'),
 surface text NOT NULL CHECK(surface ~ '^[a-z0-9_-]{1,32}$'),
 device text NOT NULL CHECK(device IN ('phone','computer')),
 uses integer NOT NULL DEFAULT 0 CHECK(uses>=0),
 empty integer NOT NULL DEFAULT 0 CHECK(empty>=0),
 PRIMARY KEY(day,event,surface,device)
);
COMMENT ON TABLE public.pnm_usage_daily IS 'How often each Poker Near Me page and button is used, per day. Holds no person, place, address or search text.';
ALTER TABLE public.pnm_usage_daily ENABLE ROW LEVEL SECURITY;
CREATE POLICY internal_only ON public.pnm_usage_daily FOR ALL USING(false) WITH CHECK(false);
REVOKE ALL ON TABLE public.pnm_usage_daily FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.pnm_count_usage(p_event text,p_surface text,p_device text,p_empty boolean DEFAULT false) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 INSERT INTO public.pnm_usage_daily AS u(day,event,surface,device,uses,empty)
 VALUES((now() AT TIME ZONE 'America/Chicago')::date,p_event,p_surface,p_device,1,CASE WHEN p_empty THEN 1 ELSE 0 END)
 ON CONFLICT(day,event,surface,device) DO UPDATE SET uses=u.uses+1,empty=u.empty+excluded.empty;
$$;
REVOKE ALL ON FUNCTION public.pnm_count_usage(text,text,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pnm_count_usage(text,text,text,boolean) TO service_role;

CREATE FUNCTION public.pnm_usage_report(p_days integer DEFAULT 30) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 WITH d AS (SELECT (now() AT TIME ZONE 'America/Chicago')::date AS today, least(greatest(coalesce(p_days,30),1),365) AS n)
 SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.uses DESC,r.event,r.surface),'[]'::jsonb) FROM (
  SELECT u.event,u.surface,
   coalesce(sum(u.uses) FILTER(WHERE u.day>d.today-d.n),0)::integer AS uses,
   coalesce(sum(u.uses) FILTER(WHERE u.day>d.today-d.n AND u.device='phone'),0)::integer AS phone,
   coalesce(sum(u.empty) FILTER(WHERE u.day>d.today-d.n),0)::integer AS empty,
   coalesce(sum(u.uses) FILTER(WHERE u.day<=d.today-d.n),0)::integer AS before
  FROM public.pnm_usage_daily u,d WHERE u.day>d.today-2*d.n GROUP BY u.event,u.surface) r;
$$;
REVOKE ALL ON FUNCTION public.pnm_usage_report(integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pnm_usage_report(integer) TO service_role;

DO $post$ BEGIN
 IF has_function_privilege('anon','public.pnm_count_usage(text,text,text,boolean)','EXECUTE') OR has_function_privilege('authenticated','public.pnm_usage_report(integer)','EXECUTE')
  OR has_table_privilege('authenticated','public.pnm_usage_daily','SELECT') OR NOT has_function_privilege('service_role','public.pnm_count_usage(text,text,text,boolean)','EXECUTE')
 THEN RAISE EXCEPTION 'usage count access is wrong'; END IF;
END $post$;
