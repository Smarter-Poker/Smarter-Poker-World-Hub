-- TIER: 3. AUTHOR: Claude. IRREVERSIBLE: no.
-- AFFECTS: public.hub_navigation_daily (new), public.record_hub_navigation(text,text,text) (new).
-- WHY: Players report that features are hard to find, and nothing shows which
-- ones they look for, miss, or ask for help with.
-- HOW: One running total per day, action, feature and starting point. There is
-- no account, device, address or typed search in the row, by design: a count is
-- all the report needs. Both objects are service-only.
-- @live-proof: to_regclass('public.hub_navigation_daily') IS NOT NULL
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '8s';

CREATE TABLE public.hub_navigation_daily (
  day    date   NOT NULL,
  kind   text   NOT NULL CHECK (kind IN ('open','none','guide','task','trouble','explain')),
  target text   NOT NULL CHECK (target ~ '^[a-z0-9-]{1,48}$'),
  source text   NOT NULL CHECK (source ~ '^[a-z0-9-]{1,48}$'),
  total  bigint NOT NULL DEFAULT 1 CHECK (total > 0),
  PRIMARY KEY (day, kind, target, source)
);
ALTER TABLE public.hub_navigation_daily ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.hub_navigation_daily FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.hub_navigation_daily TO service_role;

CREATE FUNCTION public.record_hub_navigation(p_kind text, p_target text, p_source text)
RETURNS void LANGUAGE sql SECURITY INVOKER
SET search_path = public, extensions
AS $fn$
  INSERT INTO public.hub_navigation_daily AS counts (day, kind, target, source)
  VALUES ((statement_timestamp() AT TIME ZONE 'America/Chicago')::date, p_kind, p_target, p_source)
  ON CONFLICT (day, kind, target, source) DO UPDATE SET total = counts.total + 1;
$fn$;
REVOKE ALL ON FUNCTION public.record_hub_navigation(text,text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_hub_navigation(text,text,text) TO service_role;

-- @probe-for: public.record_hub_navigation
DO $post$
DECLARE
  rpc regprocedure := 'public.record_hub_navigation(text,text,text)'::regprocedure;
  tbl regclass := 'public.hub_navigation_daily'::regclass;
BEGIN
  IF has_function_privilege('anon', rpc, 'EXECUTE')
     OR has_function_privilege('authenticated', rpc, 'EXECUTE')
     OR NOT has_function_privilege('service_role', rpc, 'EXECUTE')
     OR has_table_privilege('anon', tbl, 'SELECT')
     OR has_table_privilege('authenticated', tbl, 'SELECT')
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = tbl) THEN
    RAISE EXCEPTION 'post-apply failed: hub navigation access';
  END IF;
END $post$;
COMMIT;
