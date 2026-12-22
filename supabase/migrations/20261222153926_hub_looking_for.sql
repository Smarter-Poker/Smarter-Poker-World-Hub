-- TIER: 3. AUTHOR: Claude. IRREVERSIBLE: no.
-- AFFECTS: public.hub_looking_for (new), public.record_hub_looking_for(text) (new).
-- WHY: A search that finds nothing was only counted, so nobody could see what
-- the player wanted and add it.
-- HOW: The player may choose to send a few words. A row is those words and a
-- day: no account, address, device or time. Rows older than 90 days go with
-- the next one that arrives. Both objects are service-only.
-- @live-proof: to_regclass('public.hub_looking_for') IS NOT NULL AND to_regprocedure('public.record_hub_looking_for(text)') IS NOT NULL
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '8s';

CREATE TABLE public.hub_looking_for (
  id    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  day   date NOT NULL DEFAULT ((statement_timestamp() AT TIME ZONE 'America/Chicago')::date),
  words text NOT NULL CHECK (char_length(words) BETWEEN 2 AND 120)
);
CREATE INDEX hub_looking_for_day_idx ON public.hub_looking_for (day);
ALTER TABLE public.hub_looking_for ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.hub_looking_for FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, DELETE ON TABLE public.hub_looking_for TO service_role;

CREATE FUNCTION public.record_hub_looking_for(p_words text)
RETURNS void LANGUAGE sql SECURITY INVOKER
SET search_path = public, pg_temp
AS $fn$
  DELETE FROM public.hub_looking_for WHERE day < (statement_timestamp() AT TIME ZONE 'America/Chicago')::date - 90;
  INSERT INTO public.hub_looking_for (words) VALUES (p_words);
$fn$;
REVOKE ALL ON FUNCTION public.record_hub_looking_for(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_hub_looking_for(text) TO service_role;

-- @probe-for: public.record_hub_looking_for
DO $post$
DECLARE
  rpc regprocedure := 'public.record_hub_looking_for(text)'::regprocedure;
  tbl regclass := 'public.hub_looking_for'::regclass;
BEGIN
  IF has_function_privilege('anon', rpc, 'EXECUTE')
     OR has_function_privilege('authenticated', rpc, 'EXECUTE')
     OR NOT has_function_privilege('service_role', rpc, 'EXECUTE')
     OR has_table_privilege('anon', tbl, 'SELECT')
     OR has_table_privilege('authenticated', tbl, 'SELECT')
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = tbl) THEN
    RAISE EXCEPTION 'post-apply failed: hub looking-for access';
  END IF;
END $post$;
COMMIT;
