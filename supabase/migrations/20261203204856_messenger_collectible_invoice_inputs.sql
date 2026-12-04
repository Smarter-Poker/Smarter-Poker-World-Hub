-- Tier 3. Read-only projection of the signed, issued club calculation.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $migration$
DECLARE
 target regprocedure := 'public.fn_messenger_invoice_row(uuid,uuid)'::regprocedure;
 definition text := pg_get_functiondef(target);
 prior text := $before$jsonb_build_object('calculation',jsonb_build_object('weekly_collection',(SELECT jsonb_object_agg(key,value)
    FROM jsonb_each(inv.breakdown->'weekly_collection') WHERE key IN('version','basis','net_before_advances','prior_advance_to_union','net_after_advances'))$before$;
 updated text := $after$jsonb_build_object('purpose','Weekly Player Result After Club Rakeback','details','[]'::jsonb,'calculation',jsonb_build_object('weekly_collection',(SELECT jsonb_object_agg(key,value)
    FROM jsonb_each(inv.breakdown->'weekly_collection') WHERE key IN('version','basis','player_win_loss','rakeback_credit','net_before_advances','prior_advance_to_union','net_after_advances'))$after$;
BEGIN
 IF md5(definition) <> 'be6c1c350e2527ab56058f592b6794ab' OR strpos(definition,prior)=0 THEN RAISE EXCEPTION 'Unexpected fn_messenger_invoice_row definition'; END IF;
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
 target regprocedure := 'public.fn_messenger_invoice_row(uuid,uuid)'::regprocedure;
 definition text := pg_get_functiondef(target);
 prior text := $before$jsonb_build_object('purpose','Weekly Player Result After Club Rakeback','details','[]'::jsonb,'calculation',jsonb_build_object('weekly_collection',(SELECT jsonb_object_agg(key,value)
    FROM jsonb_each(inv.breakdown->'weekly_collection') WHERE key IN('version','basis','player_win_loss','rakeback_credit','net_before_advances','prior_advance_to_union','net_after_advances'))$before$;
 updated text := $after$jsonb_build_object('calculation',jsonb_build_object('weekly_collection',(SELECT jsonb_object_agg(key,value)
    FROM jsonb_each(inv.breakdown->'weekly_collection') WHERE key IN('version','basis','net_before_advances','prior_advance_to_union','net_after_advances'))$after$;
BEGIN
 IF md5(replace(definition, prior, updated)) <> 'be6c1c350e2527ab56058f592b6794ab' OR strpos(definition,prior)=0 THEN RAISE EXCEPTION 'Unexpected fn_messenger_invoice_row definition'; END IF;
 EXECUTE replace(definition,prior,updated);
 IF has_function_privilege('authenticated',target,'EXECUTE') OR has_function_privilege('anon',target,'EXECUTE')
 OR NOT has_function_privilege('service_role',target,'EXECUTE') THEN RAISE EXCEPTION 'Unexpected reader privileges'; END IF;
END $migration$;
COMMIT;
*/
