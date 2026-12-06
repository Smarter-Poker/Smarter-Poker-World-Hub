-- Tier 3. Read-only projection of the signed, issued club calculation.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $migration$
DECLARE
 target regprocedure := 'public.fn_messenger_weekly_club_details(uuid,uuid)'::regprocedure;
 definition text := pg_get_functiondef(target);
 prior text := $before$'settled_in_chips',square.breakdown->'settled_in_chips','presettled',square.breakdown->'presettled',
     'paid',payment->'paid','remaining',payment->'remaining','status',payment->'status');$before$;
 updated text := $after$'settled_in_chips',square.breakdown->'settled_in_chips','presettled',square.breakdown->'presettled',
     'paid',payment->'paid','remaining',payment->'remaining','status',payment->'status')
     || CASE WHEN square.breakdown#>>'{weekly_collection,basis}'='player_result_plus_rakeback'
      AND square.breakdown#>'{weekly_collection,version}'='1'::jsonb THEN
      jsonb_build_object('weekly_collection',(SELECT jsonb_object_agg(key,value) FROM jsonb_each(square.breakdown->'weekly_collection')
       WHERE key IN('version','basis','player_win_loss','rakeback_credit','net_before_advances','prior_advance_to_union','net_after_advances')))
     ELSE '{}'::jsonb END;$after$;
BEGIN
 IF md5(definition) <> '717f9542ffd3ed70bf1cb0e031cb5cb0' OR strpos(definition,prior)=0 THEN RAISE EXCEPTION 'Unexpected fn_messenger_weekly_club_details definition'; END IF;
 EXECUTE replace(definition,prior,updated);
 IF has_function_privilege('authenticated',target,'EXECUTE') OR has_function_privilege('anon',target,'EXECUTE')
 OR NOT has_function_privilege('service_role',target,'EXECUTE') THEN RAISE EXCEPTION 'Unexpected reader privileges'; END IF;
END $migration$;
COMMIT;

-- Rollback in a separately qualified migration.
/*
BEGIN;
SET LOCAL lock_timeout='3s';
DO $migration$
DECLARE
 target regprocedure := 'public.fn_messenger_weekly_club_details(uuid,uuid)'::regprocedure;
 definition text := pg_get_functiondef(target);
 prior text := $before$'settled_in_chips',square.breakdown->'settled_in_chips','presettled',square.breakdown->'presettled',
     'paid',payment->'paid','remaining',payment->'remaining','status',payment->'status')
     || CASE WHEN square.breakdown#>>'{weekly_collection,basis}'='player_result_plus_rakeback'
      AND square.breakdown#>'{weekly_collection,version}'='1'::jsonb THEN
      jsonb_build_object('weekly_collection',(SELECT jsonb_object_agg(key,value) FROM jsonb_each(square.breakdown->'weekly_collection')
       WHERE key IN('version','basis','player_win_loss','rakeback_credit','net_before_advances','prior_advance_to_union','net_after_advances')))
     ELSE '{}'::jsonb END;$before$;
 updated text := $after$'settled_in_chips',square.breakdown->'settled_in_chips','presettled',square.breakdown->'presettled',
     'paid',payment->'paid','remaining',payment->'remaining','status',payment->'status');$after$;
BEGIN
 IF md5(replace(definition, prior, updated)) <> '717f9542ffd3ed70bf1cb0e031cb5cb0' OR strpos(definition,prior)=0 THEN RAISE EXCEPTION 'Unexpected fn_messenger_weekly_club_details definition'; END IF;
 EXECUTE replace(definition,prior,updated);
 IF has_function_privilege('authenticated',target,'EXECUTE') OR has_function_privilege('anon',target,'EXECUTE')
 OR NOT has_function_privilege('service_role',target,'EXECUTE') THEN RAISE EXCEPTION 'Unexpected reader privileges'; END IF;
END $migration$;
COMMIT;
*/
