CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.actor',true),'')::uuid $$;
REVOKE ALL ON FUNCTION ca_union_set_statement_paid(uuid,boolean,numeric,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION ca_union_set_statement_paid(uuid,boolean,numeric,text) TO authenticated;
INSERT INTO settlement_invoices(id,club_id,invoice_number,invoice_type,net_amount,status,breakdown)
SELECT ('00000000-0000-4000-8000-'||lpad(seq::text,12,'0'))::uuid,'00000000-0000-4000-8000-000000000010',seq::text,
 'union_weekly_squareup',abs(amount),status,jsonb_build_object('union_id','00000000-0000-4000-8000-000000000099',
 'direction',CASE WHEN amount>0 THEN 'club owes union' ELSE 'union owes club' END,
 'period_end',CASE WHEN seq=87 THEN '2026-11-30T08:00:00Z' ELSE '2026-11-23T08:00:00Z' END,'weekly_collection',jsonb_build_object('version',1,'net_after_advances',amount))
FROM (VALUES(83,100,'generated'),(84,58,'generated'),(85,17,'disputed'),(86,42,'cancelled'),(87,-45,'generated')) f(seq,amount,status);
INSERT INTO settlement_invoices(id,club_id,invoice_number,invoice_type,net_amount,status,breakdown,adjusts_invoice_id)
VALUES(gen_random_uuid(),'00000000-0000-4000-8000-000000000010','CN','union_weekly_credit_note',5,'generated','{}','00000000-0000-4000-8000-000000000087');

-- Preserve the document fields in the deployed immutability rule while permitting the
-- four legacy payment-audit keys that the documented reversal updates.
CREATE OR REPLACE FUNCTION test_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (to_jsonb(OLD)-ARRAY['status','updated_at','breakdown']) IS DISTINCT FROM (to_jsonb(NEW)-ARRAY['status','updated_at','breakdown'])
 OR (OLD.breakdown-ARRAY['paid_total','paid_at','paid_by','payments']) IS DISTINCT FROM (NEW.breakdown-ARRAY['paid_total','paid_at','paid_by','payments'])
 THEN RAISE EXCEPTION 'Issued original changed'; END IF;
 RETURN NEW;
END $$;
INSERT INTO settlement_invoices(id,club_id,invoice_number,invoice_type,net_amount,status,breakdown)
VALUES('00000000-0000-4000-8000-000000000088','00000000-0000-4000-8000-000000000010','LEGACY','union_weekly_squareup',100,'paid',
 '{"direction":"club owes union","union_id":"00000000-0000-4000-8000-000000000099","paid_total":100,"payments":[{"amount":100}]}'::jsonb);

INSERT INTO settlement_invoices(id,club_id,invoice_number,invoice_type,net_amount,status,breakdown)
VALUES('00000000-0000-4000-8000-000000000089','00000000-0000-4000-8000-000000000010','CREDITED','union_weekly_squareup',42,'generated',
 '{"direction":"club owes union","union_id":"00000000-0000-4000-8000-000000000099"}'),
 ('00000000-0000-4000-8000-000000000090','00000000-0000-4000-8000-000000000010','STATUS-ONLY','union_weekly_squareup',42,'paid',
 '{"direction":"club owes union","union_id":"00000000-0000-4000-8000-000000000099","paid_total":42}');
INSERT INTO settlement_invoices(id,club_id,invoice_number,invoice_type,net_amount,status,breakdown,adjusts_invoice_id)
VALUES(gen_random_uuid(),'00000000-0000-4000-8000-000000000010','FULL-CN','union_weekly_credit_note',42,'generated','{}','00000000-0000-4000-8000-000000000089');
INSERT INTO profiles VALUES('00000000-0000-4000-8000-000000000005','Receiving Club Owner','clubowner');
INSERT INTO clubs(id,name,union_id) VALUES('00000000-0000-4000-8000-000000000011','Receiving Club','00000000-0000-4000-8000-000000000099');
INSERT INTO club_members VALUES('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000005',true,'active','active','owner');
INSERT INTO settlement_invoices(id,club_id,invoice_number,invoice_type,net_amount,status,breakdown)
VALUES('00000000-0000-4000-8000-000000000091','00000000-0000-4000-8000-000000000011','UNION-OWES','union_weekly_squareup',50,'generated',
 '{"direction":"union owes club","union_id":"00000000-0000-4000-8000-000000000099"}');
