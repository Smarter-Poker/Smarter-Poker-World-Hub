BEGIN;
DO $pin$
BEGIN
 IF md5(pg_get_functiondef('public.fn_agent_statement_headline(jsonb)'::regprocedure)) IS DISTINCT FROM 'b883b294a156f974e554b9d617510eb9' THEN
  RAISE EXCEPTION 'Agent statement headline changed. Review before replacing.';
 END IF;
END $pin$;

CREATE OR REPLACE FUNCTION public.fn_agent_statement_headline(p_statement jsonb)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
 SELECT CASE
  WHEN b->>'direction'='none' THEN 'Nothing Owed This Week'
  WHEN b->>'document'='receipt' AND b->>'status'='paid' THEN
   (b->>'counterparty')||' Paid You '||to_char((b->>'amount')::numeric,'FM999,999,999,990.00')
  WHEN b->>'direction'='agent_owes_club' THEN
   CASE WHEN b->>'status'='paid' OR (b->>'remaining')::numeric=0 THEN 'Nothing Owed This Week'
    ELSE 'You Owe '||(b->>'counterparty')||' '||to_char(coalesce(b->>'remaining',b->>'amount')::numeric,'FM999,999,999,990.00') END
  ELSE (b->>'counterparty')||' Owes You '||to_char((b->>'amount')::numeric,'FM999,999,999,990.00') END
 FROM (SELECT p_statement->'bottom_line' AS b) line
$function$;

DO $test$
DECLARE
 b jsonb := '{"direction":"agent_owes_club","document":"invoice","amount":10,"remaining":2.25,"counterparty":"Club"}';
BEGIN
 IF public.fn_agent_statement_headline(jsonb_build_object('bottom_line',b)) IS DISTINCT FROM 'You Owe Club 2.25'
 OR public.fn_agent_statement_headline(jsonb_build_object('bottom_line',b||'{"remaining":0}'::jsonb)) IS DISTINCT FROM 'Nothing Owed This Week'
 OR public.fn_agent_statement_headline('{"bottom_line":{"direction":"upline_owes_agent","counterparty":"Agent","amount":8,"document":"receipt","status":"paid"}}') IS DISTINCT FROM 'Agent Paid You 8.00' THEN
  RAISE EXCEPTION 'Incorrect weekly agent headline';
 END IF;
END $test$;
COMMIT;
