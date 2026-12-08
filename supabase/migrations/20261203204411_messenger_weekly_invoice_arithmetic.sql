-- Tier 3. Project only immutable invoice arithmetic into the existing service-only
-- reader used by Messenger and the Outstanding list. Historical documents have
-- no versioned snapshot. No receipt, invoice row, authority or balance is changed.
BEGIN;
DO $migration$
DECLARE
 target regprocedure := 'public.fn_messenger_invoice_row(uuid,uuid)'::regprocedure;
 original text := pg_get_functiondef(target);
 anchor text := $anchor$'receipts',v_receipts,'club_id',inv.club_id,'club_name',v_club);$anchor$;
 projection text := $projection$'receipts',v_receipts,'club_id',inv.club_id,'club_name',v_club)
 || CASE
 WHEN v_kind='credit' AND inv.breakdown#>'{weekly_credit_basis,version}'='1'::jsonb THEN
  jsonb_build_object('calculation',jsonb_build_object('weekly_credit_basis',(SELECT jsonb_object_agg(key,value)
    FROM jsonb_each(inv.breakdown->'weekly_credit_basis') WHERE key IN('version','credit_line','agent_wallet_before_rakeback')),
   'issued_amount',bill.debt_owed))
 WHEN v_kind='union' AND inv.breakdown#>'{weekly_collection,version}'='1'::jsonb THEN
  jsonb_build_object('calculation',jsonb_build_object('weekly_collection',(SELECT jsonb_object_agg(key,value)
    FROM jsonb_each(inv.breakdown->'weekly_collection') WHERE key IN('version','basis','net_before_advances','prior_advance_to_union','net_after_advances')),
   'weekly_player_results',(SELECT jsonb_object_agg(key,value)
    FROM jsonb_each(CASE WHEN jsonb_typeof(inv.breakdown->'weekly_player_results')='object' THEN inv.breakdown->'weekly_player_results' ELSE '{}'::jsonb END)
    WHERE key IN('version','sign_convention','total_net_loss','rakeback_credit','eco_charge','weekly_net_due_to_union')),'issued_amount',abs(inv.net_amount)))
 ELSE '{}'::jsonb END;$projection$;
BEGIN
 IF md5(original)<>'02539c30c9268df81b9d4171b14f1d6a' OR strpos(original,anchor)=0 THEN
  RAISE EXCEPTION 'Unexpected Messenger invoice reader predecessor';
 END IF;
 EXECUTE replace(original,anchor,projection);
 IF strpos(pg_get_functiondef(target),projection)=0 OR has_function_privilege('authenticated',target,'EXECUTE')
 OR has_function_privilege('anon',target,'EXECUTE') OR NOT has_function_privilege('service_role',target,'EXECUTE') THEN
  RAISE EXCEPTION 'Invoice arithmetic projection failed verification';
 END IF;
END $migration$;
COMMIT;

-- Rollback as a separately qualified migration. Restore only this projection.
/*
BEGIN;
DO $rollback$
DECLARE
 target regprocedure := 'public.fn_messenger_invoice_row(uuid,uuid)'::regprocedure;
 original text := pg_get_functiondef(target);
 anchor text := $anchor$'receipts',v_receipts,'club_id',inv.club_id,'club_name',v_club);$anchor$;
 projection text := $projection$'receipts',v_receipts,'club_id',inv.club_id,'club_name',v_club)
 || CASE
 WHEN v_kind='credit' AND inv.breakdown#>'{weekly_credit_basis,version}'='1'::jsonb THEN
  jsonb_build_object('calculation',jsonb_build_object('weekly_credit_basis',(SELECT jsonb_object_agg(key,value)
    FROM jsonb_each(inv.breakdown->'weekly_credit_basis') WHERE key IN('version','credit_line','agent_wallet_before_rakeback')),
   'issued_amount',bill.debt_owed))
 WHEN v_kind='union' AND inv.breakdown#>'{weekly_collection,version}'='1'::jsonb THEN
  jsonb_build_object('calculation',jsonb_build_object('weekly_collection',(SELECT jsonb_object_agg(key,value)
    FROM jsonb_each(inv.breakdown->'weekly_collection') WHERE key IN('version','basis','net_before_advances','prior_advance_to_union','net_after_advances')),
   'weekly_player_results',(SELECT jsonb_object_agg(key,value)
    FROM jsonb_each(CASE WHEN jsonb_typeof(inv.breakdown->'weekly_player_results')='object' THEN inv.breakdown->'weekly_player_results' ELSE '{}'::jsonb END)
    WHERE key IN('version','sign_convention','total_net_loss','rakeback_credit','eco_charge','weekly_net_due_to_union')),'issued_amount',abs(inv.net_amount)))
 ELSE '{}'::jsonb END;$projection$;
BEGIN
 IF strpos(original,projection)=0 OR md5(replace(original,projection,anchor))<>'02539c30c9268df81b9d4171b14f1d6a' THEN
  RAISE EXCEPTION 'Messenger invoice reader has since changed';
 END IF;
 EXECUTE replace(original,projection,anchor);
END $rollback$;
COMMIT;
*/
