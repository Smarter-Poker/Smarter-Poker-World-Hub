SET test.actor='00000000-0000-4000-8000-000000000004';
SET test.service='false';
SET ROLE authenticated;
DO $$ DECLARE inv uuid:='00000000-0000-4000-8000-000000000083'; BEGIN
 IF (ca_union_statement_payment_actions(inv)->>'receive')::boolean THEN RAISE EXCEPTION 'Unauthorized action visible'; END IF;
 BEGIN PERFORM ca_union_set_statement_paid(inv,true); RAISE EXCEPTION 'Wrong user received payment'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SET test.actor='00000000-0000-4000-8000-000000000001';
DO $$ DECLARE inv uuid:='00000000-0000-4000-8000-000000000083'; r jsonb; BEGIN
 IF ca_union_statement_payment_actions(inv)->>'receive' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Creditor cannot receive'; END IF;
 r:=ca_union_set_statement_paid(inv,true,31,'cash receipt 001');
 IF (r->>'remaining')::numeric<>69 OR r->>'chips_transferred'<>'false' THEN RAISE EXCEPTION 'Wrong partial: %',r; END IF;
 r:=ca_union_set_statement_paid(inv,true,31,'cash receipt 001');
 IF r->>'duplicate' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Duplicate receipt'; END IF;
 BEGIN PERFORM ca_union_set_statement_paid('00000000-0000-4000-8000-000000000085',true); RAISE EXCEPTION 'Disputed accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM ca_union_set_statement_paid('00000000-0000-4000-8000-000000000086',true); RAISE EXCEPTION 'Cancelled accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
DO $$ DECLARE old_invoice uuid:='00000000-0000-4000-8000-000000000088'; r jsonb; BEGIN
 IF ca_union_statement_payment_actions(old_invoice)->>'reopen' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Legacy correction unavailable'; END IF;
 r:=ca_union_set_statement_paid(old_invoice,false,NULL,'Correction');
 IF r->>'status' IS DISTINCT FROM 'generated' OR (r->>'paid_total')::numeric<>0 THEN RAISE EXCEPTION 'Legacy correction failed'; END IF;
END $$;
RESET ROLE;
SET test.service='true';
DO $$ DECLARE actor uuid:='00000000-0000-4000-8000-000000000001'; inv uuid:='00000000-0000-4000-8000-000000000083'; r jsonb; BEGIN
 r:=fn_accounting_record_received_payment(actor,inv,gen_random_uuid(),31,100,'cash receipt 001');
 IF r->>'duplicate' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Messenger replayed a CA receipt'; END IF;
 BEGIN
   PERFORM fn_accounting_mark_invoices_paid(actor,jsonb_build_array(jsonb_build_object(
     'invoice_id',inv,'operation_id',gen_random_uuid(),'expected_remaining',100)));
   RAISE EXCEPTION 'Stale balance accepted';
 EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL; END;
 r:=fn_accounting_record_received_payment(actor,inv,gen_random_uuid(),69,69,'Messenger final');
 BEGIN
   PERFORM fn_accounting_mark_invoices_paid(actor,jsonb_build_array(jsonb_build_object(
     'invoice_id',inv,'operation_id',gen_random_uuid(),'expected_remaining',69)));
   RAISE EXCEPTION 'Closed invoice accepted';
 EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL; END;
 IF (SELECT count(*) FROM accounting_received_payments WHERE invoice_id=inv)<>2 THEN
   RAISE EXCEPTION 'Conflicting requests changed receipts';
 END IF;

 IF r->>'status' IS DISTINCT FROM 'paid' OR (SELECT sum(amount) FROM accounting_received_payments WHERE invoice_id=inv)<>100 THEN RAISE EXCEPTION 'Incorrect shared total'; END IF;
 IF (ca_union_statement_payment_actions(inv)->>'reopen')::boolean THEN RAISE EXCEPTION 'Immutable receipt can be reopened'; END IF;
 BEGIN PERFORM ca_union_set_statement_paid(inv,false); RAISE EXCEPTION 'Reopened immutable receipt'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 SELECT x INTO STRICT r FROM jsonb_array_elements(ca_club_union_invoices('00000000-0000-4000-8000-000000000010',52)) x WHERE x->>'invoice_id'='00000000-0000-4000-8000-000000000087';
 IF (r->>'outstanding')::numeric<>40 OR (r->>'applied_credits')::numeric<>5 THEN RAISE EXCEPTION 'Incorrect club credit %',r; END IF;
END $$;

DO $$ DECLARE r jsonb; inv uuid:='00000000-0000-4000-8000-000000000083'; BEGIN
 r:=ca_union_set_statement_paid(inv,true,31,'cash receipt 001');
 IF r->>'duplicate' IS DISTINCT FROM 'true' OR (r->>'amount')::numeric<>31 THEN RAISE EXCEPTION 'Replay after final failed'; END IF;
 BEGIN PERFORM ca_union_set_statement_paid(inv,true,32,'cash receipt 001'); RAISE EXCEPTION 'Conflicting amount accepted'; EXCEPTION WHEN unique_violation THEN NULL; END;
 r:=ca_union_statement_board('00000000-0000-4000-8000-000000000099','2026-11-30');
 IF r->'clubs'->0->'weekly_collection'->>'net_after_advances' IS DISTINCT FROM '-45' OR (r->'clubs'->0->>'outstanding')::numeric<>40 THEN RAISE EXCEPTION 'Versioned board omits signed basis or credits: %',r; END IF;
END $$;

DO $$ DECLARE credited uuid:='00000000-0000-4000-8000-000000000089'; unavailable uuid:='00000000-0000-4000-8000-000000000090'; BEGIN
 IF ca_union_statement_payment_actions(credited)->>'receive' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'Full credit still has payable action'; END IF;
 IF ca_union_statement_payment_actions(unavailable)->>'reopen' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'Payment without evidence can be reopened'; END IF;
 BEGIN PERFORM ca_union_set_statement_paid(unavailable,true); RAISE EXCEPTION 'Payment without evidence asserted as paid'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
SET test.service='false';
SET ROLE authenticated;
DO $$ DECLARE inv uuid:='00000000-0000-4000-8000-000000000091'; BEGIN
 IF ca_union_statement_payment_actions(inv)->>'receive' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'Paying union saw receipt control'; END IF;
 BEGIN PERFORM ca_union_set_statement_paid(inv,true); RAISE EXCEPTION 'Paying union marked its own debt paid'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('test.actor','00000000-0000-4000-8000-000000000005',true);
 IF ca_union_statement_payment_actions(inv)->>'receive' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Receiving club cannot see action'; END IF;
 IF ca_union_set_statement_paid(inv,true)->>'status' IS DISTINCT FROM 'paid' THEN RAISE EXCEPTION 'Receiving club cannot confirm'; END IF;
END $$;

RESET ROLE;
SELECT 'candidate_function_hash '||proname||' '||md5(pg_get_functiondef(oid)) AS installed_function
FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN
  ('ca_union_set_statement_paid','ca_union_statement_payment_actions','fn_accounting_record_received_payment','ca_union_statement_board','ca_club_union_invoices') ORDER BY proname;
