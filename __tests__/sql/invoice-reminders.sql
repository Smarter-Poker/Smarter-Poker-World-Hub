\set ON_ERROR_STOP on
-- Unpaid invoice reminders (migrations 20261203010000 and 20261203010100): 48 hour nudge, 5 day
-- flag, consolidation, backlog seeding, maintenance window, idempotent runs.
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
END $$;
CREATE SCHEMA extensions;
CREATE TABLE social_conversations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),is_group boolean,group_name text,last_message_at timestamptz,last_message_preview text,updated_at timestamptz,context_entity_id uuid,context_entity_type text);
CREATE TABLE social_conversation_participants(conversation_id uuid,user_id uuid,context_entity_id uuid,context_entity_type text,UNIQUE(conversation_id,user_id));
CREATE TABLE social_messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),conversation_id uuid,sender_id uuid,content text NOT NULL,message_type text,media_metadata jsonb,created_at timestamptz DEFAULT clock_timestamp());
CREATE TABLE notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL,type text NOT NULL,title text NOT NULL,message text,data jsonb,read boolean,action_url text,metadata jsonb,actor_id uuid,created_at timestamptz DEFAULT clock_timestamp());
CREATE TABLE accounting_invoice_deliveries(invoice_id uuid,recipient_id uuid,message_id uuid);
CREATE TABLE messenger_hidden_messages(user_id uuid,message_id uuid);
CREATE FUNCTION fn_messenger_message_visible_to(uuid,uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE TABLE profiles(id uuid PRIMARY KEY,display_name text,username text);
CREATE TABLE unions(id uuid PRIMARY KEY,name text,owner_id uuid);
CREATE TABLE clubs(id uuid PRIMARY KEY,name text,union_id uuid,owner_id uuid);
CREATE TABLE agents(id uuid PRIMARY KEY,user_id uuid,club_id uuid,parent_agent_id uuid,status text,role text,credit_limit numeric,credit_used numeric);
CREATE TABLE club_members(club_id uuid,user_id uuid,is_active boolean,membership_lifecycle_status text,status text,role text);
CREATE TABLE credit_invoices(id uuid PRIMARY KEY,agent_id uuid,period_start timestamptz,period_end timestamptz,debt_owed numeric,amount_paid numeric,amount_remaining numeric,status text,due_date timestamptz,created_at timestamptz DEFAULT now(),paid_at timestamptz,void_reason text);
CREATE TABLE settlement_invoices(id uuid PRIMARY KEY,club_id uuid,invoice_number text,invoice_type text,net_amount numeric,status text,due_at timestamptz,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now(),breakdown jsonb,source_credit_invoice_id uuid,adjusts_invoice_id uuid);
CREATE FUNCTION fn_caller_is_engine() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT coalesce(current_setting('test.service',true),'false')='true' $$;
CREATE FUNCTION fn_is_union_overseer(u uuid,p uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT u='00000000-0000-4000-8000-000000000099'::uuid AND p='00000000-0000-4000-8000-000000000001'::uuid $$;
\ir ../../supabase/migrations/20261117190700_accounting_received_payments.sql
\ir ../../supabase/migrations/20261202232200_invoice_outstanding_reader_and_one_tap_mark_paid.sql
\ir ../../supabase/migrations/20261203010000_unpaid_invoice_reminders_tables.sql
\ir ../../supabase/migrations/20261203010100_unpaid_invoice_reminders.sql

-- 01 kingfish (union owner, owns Kings Club), 02 agent Twin (Kings Club),
-- 05 savage (owns Club Savage), 06 co-owner of Club Savage, 07 owner of the
-- standalone Lone Club, 08 agent Solo (Lone Club), sys = Smarter.Poker Official.
INSERT INTO profiles VALUES
 ('00000000-0000-4000-8000-000000000001','Kingfish','kingfish'),('00000000-0000-4000-8000-000000000002','Twin','twin'),
 ('00000000-0000-4000-8000-000000000005',null,'savage'),('00000000-0000-4000-8000-000000000006','Cohort','cohort'),
 ('00000000-0000-4000-8000-000000000007','Loner','loner'),('00000000-0000-4000-8000-000000000008','Solo','solo'),
 ('2d1cd6c3-5700-4af9-a271-d4863fdab20d','Smarter.Poker Official','smarterpoker');
INSERT INTO unions VALUES('00000000-0000-4000-8000-000000000099','Midway Union','00000000-0000-4000-8000-000000000001');
INSERT INTO clubs VALUES
 ('00000000-0000-4000-8000-000000000099','Midway Union','00000000-0000-4000-8000-000000000099','00000000-0000-4000-8000-000000000001'),
 ('00000000-0000-4000-8000-000000000010','Kings Club','00000000-0000-4000-8000-000000000099','00000000-0000-4000-8000-000000000001'),
 ('00000000-0000-4000-8000-000000000011','Club Savage','00000000-0000-4000-8000-000000000099','00000000-0000-4000-8000-000000000005'),
 ('00000000-0000-4000-8000-000000000012','Lone Club',null,'00000000-0000-4000-8000-000000000007');
INSERT INTO club_members VALUES
 ('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000001',true,'active','active','owner'),
 ('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000005',true,'active','active','owner'),
 ('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000006',true,'active','active','co_owner'),
 ('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000004',false,'left','active','co_owner'),
 ('00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000007',true,'active','active','owner');
INSERT INTO agents VALUES
 ('00000000-0000-4000-8000-000000000020','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000010',null,'active','agent',1000,500),
 ('00000000-0000-4000-8000-000000000022','00000000-0000-4000-8000-000000000008','00000000-0000-4000-8000-000000000012',null,'active','agent',800,200);
-- T = Thu Dec 10 2026 10:00 AM CST (16:00 UTC).
INSERT INTO credit_invoices(id,agent_id,period_start,period_end,debt_owed,amount_paid,amount_remaining,status,due_date) VALUES
 ('00000000-0000-4000-8000-000000000030','00000000-0000-4000-8000-000000000020','2026-11-30T08:00Z','2026-12-07T08:00Z',250,0,250,'pending','2026-12-09T08:00Z'),
 ('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000022','2026-11-23T08:00Z','2026-11-30T08:00Z',400,100,300,'partial','2026-12-02T08:00Z'),
 ('00000000-0000-4000-8000-000000000032','00000000-0000-4000-8000-000000000020','2026-11-23T08:00Z','2026-11-30T08:00Z',150,0,150,'overdue','2026-12-02T08:00Z'),
 ('00000000-0000-4000-8000-000000000033','00000000-0000-4000-8000-000000000020','2026-11-30T08:00Z','2026-12-07T08:00Z',90,0,90,'disputed','2026-12-09T08:00Z');
INSERT INTO settlement_invoices(id,club_id,invoice_number,invoice_type,net_amount,status,due_at,created_at,breakdown,source_credit_invoice_id) VALUES
 ('00000000-0000-4000-8000-0000000000a1','00000000-0000-4000-8000-000000000011','MIDWAY-A','union_weekly_squareup',500,'generated','2026-12-09T01:25Z','2026-12-07T16:00Z',
  '{"union_id":"00000000-0000-4000-8000-000000000099","direction":"club owes union","period_start":"2026-11-30T08:00:00Z","period_end":"2026-12-07T08:00:00Z"}',null),
 ('00000000-0000-4000-8000-0000000000b1','00000000-0000-4000-8000-000000000011','MIDWAY-B','union_weekly_squareup',120.5,'generated','2026-12-09T01:25Z','2026-12-08T04:00Z',
  '{"union_id":"00000000-0000-4000-8000-000000000099","direction":"club owes union","period_start":"2026-11-30T08:00:00Z","period_end":"2026-12-07T08:00:00Z"}',null),
 ('00000000-0000-4000-8000-0000000000c1','00000000-0000-4000-8000-000000000011','MIDWAY-PAID','union_weekly_squareup',75,'generated',null,'2026-12-07T16:00Z',
  '{"union_id":"00000000-0000-4000-8000-000000000099","direction":"club owes union","paid_total":75}',null),
 ('00000000-0000-4000-8000-0000000000d1','00000000-0000-4000-8000-000000000011','MIDWAY-CANCEL','union_weekly_squareup',60,'cancelled',null,'2026-12-07T16:00Z',
  '{"union_id":"00000000-0000-4000-8000-000000000099","direction":"club owes union"}',null),
 ('00000000-0000-4000-8000-0000000000e1','00000000-0000-4000-8000-000000000011','MIDWAY-DISPUTE','union_weekly_squareup',61,'disputed',null,'2026-12-07T16:00Z',
  '{"union_id":"00000000-0000-4000-8000-000000000099","direction":"club owes union"}',null),
 ('00000000-0000-4000-8000-0000000000f1','00000000-0000-4000-8000-000000000011','MIDWAY-SQUARE','union_weekly_squareup',0,'generated',null,'2026-12-07T16:00Z',
  '{"union_id":"00000000-0000-4000-8000-000000000099","direction":"square"}',null),
 ('00000000-0000-4000-8000-0000000000a2','00000000-0000-4000-8000-000000000011','MIDWAY-UNION-PAYS','union_weekly_squareup',-40,'generated',null,'2026-12-08T14:00Z',
  '{"union_id":"00000000-0000-4000-8000-000000000099","direction":"union owes club","period_start":"2026-11-30T08:00:00Z","period_end":"2026-12-07T08:00:00Z"}',null),
 ('00000000-0000-4000-8000-0000000000a3','00000000-0000-4000-8000-000000000010','CA-TWIN','transaction_receipt',250,'generated','2026-12-09T08:00Z','2026-12-08T15:00Z','{"kind":"credit_invoice"}','00000000-0000-4000-8000-000000000030'),
 ('00000000-0000-4000-8000-0000000000a4','00000000-0000-4000-8000-000000000012','LONE-SOLO','transaction_receipt',400,'generated','2026-12-02T08:00Z','2026-12-04T10:00Z','{"kind":"credit_invoice"}','00000000-0000-4000-8000-000000000031'),
 ('00000000-0000-4000-8000-0000000000a5','00000000-0000-4000-8000-000000000011','MIDWAY-OLD','union_weekly_squareup',9000,'generated','2026-11-22T01:25Z','2026-11-20T16:00Z',
  '{"union_id":"00000000-0000-4000-8000-000000000099","direction":"club owes union","period_start":"2026-11-09T08:00:00Z","period_end":"2026-11-16T08:00:00Z"}',null),
 ('00000000-0000-4000-8000-0000000000a6','00000000-0000-4000-8000-000000000010','CA-TWIN-OLD','transaction_receipt',150,'generated','2026-12-02T08:00Z','2026-12-03T10:00Z','{"kind":"credit_invoice"}','00000000-0000-4000-8000-000000000032'),
 ('00000000-0000-4000-8000-0000000000a7','00000000-0000-4000-8000-000000000011','MIDWAY-NEW','union_weekly_squareup',33,'generated','2026-12-11T01:25Z','2026-12-09T16:00Z',
  '{"union_id":"00000000-0000-4000-8000-000000000099","direction":"club owes union","period_start":"2026-11-30T08:00:00Z","period_end":"2026-12-07T08:00:00Z"}',null),
 ('00000000-0000-4000-8000-0000000000a8','00000000-0000-4000-8000-000000000099','MIDWAY-HUB','union_weekly_squareup',700,'generated',null,'2026-12-07T16:00Z',
  '{"union_id":"00000000-0000-4000-8000-000000000099","direction":"club owes union"}',null),
 ('00000000-0000-4000-8000-0000000000a9','00000000-0000-4000-8000-000000000010','CA-DISPUTED','transaction_receipt',90,'generated','2026-12-09T08:00Z','2026-12-07T16:00Z','{"kind":"credit_invoice"}','00000000-0000-4000-8000-000000000033');
-- A credit note may clear a nonzero invoice before a payment receipt exists.
INSERT INTO settlement_invoices(id,club_id,invoice_number,invoice_type,net_amount,status,created_at,breakdown)
VALUES ('00000000-0000-4000-8000-0000000000f2','00000000-0000-4000-8000-000000000011','MIDWAY-CREDITED',
 'union_weekly_squareup',80,'generated','2026-12-07T16:00Z','{"union_id":"00000000-0000-4000-8000-000000000099","direction":"club owes union"}');
INSERT INTO settlement_invoices(id,club_id,invoice_number,invoice_type,net_amount,status,created_at,breakdown,adjusts_invoice_id)
VALUES ('00000000-0000-4000-8000-0000000000f3','00000000-0000-4000-8000-000000000011','MIDWAY-CREDITED-CN',
 'union_weekly_credit_note',80,'generated','2026-12-07T17:00Z','{}','00000000-0000-4000-8000-0000000000f2');
-- Twin's bill was delivered into an accounting thread.
INSERT INTO social_conversations(id,is_group,group_name) VALUES('00000000-0000-4000-8000-0000000000c0',true,'Kings Club Accounting');
INSERT INTO social_messages(id,conversation_id,sender_id,content,message_type) VALUES('00000000-0000-4000-8000-0000000000c9','00000000-0000-4000-8000-0000000000c0','00000000-0000-4000-8000-000000000001','Invoice CA-TWIN','invoice');
INSERT INTO accounting_invoice_deliveries VALUES('00000000-0000-4000-8000-0000000000a3','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-0000000000c9');
SELECT set_config('test.service','true',false);

CREATE TABLE snap AS SELECT
 (SELECT md5(string_agg(t::text,'' ORDER BY t.id)) FROM settlement_invoices t WHERE t.id<>'00000000-0000-4000-8000-0000000000b1') inv,
 (SELECT md5(string_agg(t::text,'' ORDER BY t.id)) FROM credit_invoices t) bills,
 (SELECT md5(string_agg(t::text,'' ORDER BY t.id)) FROM agents t) agents,
 (SELECT count(*) FROM accounting_received_payments) receipts;

DO $$ DECLARE r jsonb; p jsonb; n jsonb; body text; v_conv uuid; t timestamptz:='2026-12-10T16:00Z';
 kingfish uuid:='00000000-0000-4000-8000-000000000001'; twin uuid:='00000000-0000-4000-8000-000000000002';
 savage uuid:='00000000-0000-4000-8000-000000000005'; cohort uuid:='00000000-0000-4000-8000-000000000006';
 loner uuid:='00000000-0000-4000-8000-000000000007'; solo uuid:='00000000-0000-4000-8000-000000000008';
 sys uuid:='2d1cd6c3-5700-4af9-a271-d4863fdab20d';
BEGIN
 -- Display helpers match the invoice cards.
 IF fn_invoice_reminder_chips(2200.6)<>'2,200.60 Chips' OR fn_invoice_reminder_time('2026-12-02T08:00Z')<>'Wed Dec 2, 2:00 AM CST'
 OR fn_invoice_reminder_time('2026-07-15T15:00Z')<>'Wed Jul 15, 10:00 AM CDT'
 OR fn_invoice_reminder_week('2026-11-23T08:00Z','2026-11-30T08:00Z')<>'Mon Nov 23 To Sun Nov 29, 2026'
 OR fn_invoice_reminder_week('2026-12-28T08:00Z','2027-01-04T08:00Z')<>'Mon Dec 28, 2026 To Sun Jan 3, 2027'
 THEN RAISE EXCEPTION 'Display helpers wrong: % / % / %',fn_invoice_reminder_time('2026-12-02T08:00Z'),fn_invoice_reminder_week('2026-11-23T08:00Z','2026-11-30T08:00Z'),fn_invoice_reminder_week('2026-12-28T08:00Z','2027-01-04T08:00Z'); END IF;

 -- Schedule gate: 9 AM Chicago does nothing; 10 AM in CDT is the scheduled hour too.
 IF fn_invoice_reminders_tick('2026-12-10T15:00Z')->>'outcome'<>'not_scheduled_hour' THEN RAISE EXCEPTION 'Ran outside 10 AM'; END IF;
 IF fn_invoice_reminders_tick('2026-12-10T17:00Z')->>'outcome'<>'not_scheduled_hour' THEN RAISE EXCEPTION 'Ran at 11 AM'; END IF;
 IF fn_invoice_reminders_tick('2026-07-15T15:00Z')->>'outcome'<>'nothing_due' THEN RAISE EXCEPTION 'CDT 10 AM gate wrong'; END IF;
 -- Maintenance window: refused and nothing claimed.
 r:=fn_send_invoice_reminders('2026-12-10T10:30Z');
 IF r->>'outcome'<>'maintenance_window' OR EXISTS(SELECT FROM invoice_reminder_ledger) OR EXISTS(SELECT FROM social_messages WHERE sender_id=sys)
 THEN RAISE EXCEPTION 'Maintenance window not respected %',r; END IF;
 IF fn_send_invoice_reminders('2026-12-10T11:59Z')->>'outcome'<>'maintenance_window' THEN RAISE EXCEPTION '5 AM not in window'; END IF;

 -- Dry run first: read only.
 p:=fn_invoice_reminders_preview(t);
 IF (p->'nudge'->>'invoices')::int<>4 OR (p->'nudge'->>'recipients')::int<>4 OR (p->'flag'->>'invoices')::int<>3 OR (p->'flag'->>'recipients')::int<>2
 OR (p->>'backlog_seeded')::int<>3 OR jsonb_array_length(p->'messages')<>6 OR jsonb_array_length(p->'no_recipient')<>0
 THEN RAISE EXCEPTION 'Preview wrong %',p; END IF;
 IF EXISTS(SELECT FROM invoice_reminder_ledger) OR EXISTS(SELECT FROM invoice_reminder_runs WHERE as_of=t) OR EXISTS(SELECT FROM notifications)
 THEN RAISE EXCEPTION 'Preview wrote'; END IF;

 -- First scheduled run.
 r:=fn_invoice_reminders_tick(t);
 IF r->>'outcome'<>'sent' OR (r->>'nudged_invoices')::int<>4 OR (r->>'flagged_invoices')::int<>3 OR (r->>'seeded_invoices')::int<>3 OR (r->>'messages')::int<>6
 THEN RAISE EXCEPTION 'First run wrong %',r; END IF;
 -- Consolidation: one message per recipient per stage.
 IF (SELECT count(*) FROM invoice_reminder_messages)<>6 OR EXISTS(SELECT FROM invoice_reminder_messages GROUP BY run_id,stage,recipient_id HAVING count(*)>1)
 OR (SELECT count(*) FROM notifications)<>6 OR (SELECT count(*) FROM social_messages WHERE sender_id=sys)<>6
 THEN RAISE EXCEPTION 'Not consolidated'; END IF;
 IF (SELECT invoice_ids FROM invoice_reminder_messages WHERE recipient_id=savage AND stage='nudge')
  <>ARRAY['00000000-0000-4000-8000-0000000000a1','00000000-0000-4000-8000-0000000000b1']::uuid[]
 OR (SELECT invoice_ids FROM invoice_reminder_messages WHERE recipient_id=cohort AND stage='nudge')
  <>ARRAY['00000000-0000-4000-8000-0000000000a1','00000000-0000-4000-8000-0000000000b1']::uuid[]
 OR (SELECT invoice_ids FROM invoice_reminder_messages WHERE recipient_id=kingfish AND stage='nudge')<>ARRAY['00000000-0000-4000-8000-0000000000a2']::uuid[]
 OR (SELECT invoice_ids FROM invoice_reminder_messages WHERE recipient_id=twin AND stage='nudge')<>ARRAY['00000000-0000-4000-8000-0000000000a3']::uuid[]
 OR (SELECT invoice_ids FROM invoice_reminder_messages WHERE recipient_id=kingfish AND stage='flag')
  <>ARRAY['00000000-0000-4000-8000-0000000000a5','00000000-0000-4000-8000-0000000000a6']::uuid[]
 OR (SELECT invoice_ids FROM invoice_reminder_messages WHERE recipient_id=loner AND stage='flag')<>ARRAY['00000000-0000-4000-8000-0000000000a4']::uuid[]
 THEN RAISE EXCEPTION 'Recipients wrong %',(SELECT jsonb_agg(to_jsonb(m)) FROM invoice_reminder_messages m); END IF;
 -- Backlog: old invoices recorded as nudged without messaging the payers.
 IF (SELECT array_agg(invoice_id ORDER BY invoice_id) FROM invoice_reminder_ledger WHERE stage='nudge' AND delivery='seeded_backlog')
  <>ARRAY['00000000-0000-4000-8000-0000000000a4','00000000-0000-4000-8000-0000000000a5','00000000-0000-4000-8000-0000000000a6']::uuid[]
 OR EXISTS(SELECT FROM invoice_reminder_messages WHERE recipient_id=solo)
 THEN RAISE EXCEPTION 'Backlog not seeded'; END IF;
 -- Paid, cancelled, disputed, nothing owed, too new and the union hub row never fire.
 IF EXISTS(SELECT FROM invoice_reminder_ledger WHERE invoice_id IN('00000000-0000-4000-8000-0000000000c1','00000000-0000-4000-8000-0000000000d1',
  '00000000-0000-4000-8000-0000000000e1','00000000-0000-4000-8000-0000000000f1','00000000-0000-4000-8000-0000000000a7',
  '00000000-0000-4000-8000-0000000000a8','00000000-0000-4000-8000-0000000000a9'))
 THEN RAISE EXCEPTION 'Closed invoice reminded'; END IF;
 -- Message and notification content.
 SELECT m.content INTO body FROM social_messages m JOIN invoice_reminder_messages x ON x.message_id=m.id WHERE x.recipient_id=savage;
 IF body NOT LIKE 'Invoice Payment Reminder%These 2 Invoices Have Been Open For More Than 48 Hours.%' OR body NOT LIKE '%Invoice MIDWAY-A%Club Savage Owes Midway Union%Remaining: 500.00 Chips%Week: Mon Nov 30 To Sun Dec 6, 2026%Issued: Mon Dec 7, 10:00 AM CST%'
 OR body NOT LIKE '%Total Remaining: 620.50 Chips%' OR body !~ E'^[ -~\n]*$'
 THEN RAISE EXCEPTION 'Nudge body wrong %',body; END IF;
 SELECT m.content INTO body FROM social_messages m JOIN invoice_reminder_messages x ON x.message_id=m.id WHERE x.recipient_id=kingfish AND x.stage='flag';
 IF body NOT LIKE 'Unpaid Invoices Flagged%These 2 Invoices Are Still Unpaid 5 Days After They Were Issued.%Club Savage Owes Midway Union%Twin Owes Kings Club%Remaining: 150.00 Chips%' THEN RAISE EXCEPTION 'Flag body wrong %',body; END IF;
 SELECT to_jsonb(x) INTO n FROM notifications x WHERE user_id=savage;
 IF n->>'type'<>'invoice_reminder' OR n->>'title'<>'Invoice Payment Reminder' OR n->>'action_url'<>'/hub/messenger?clubId=00000000-0000-4000-8000-000000000011&folder=invoices'
 OR n->>'message'<>'2 Invoices Open For More Than 48 Hours. 620.50 Chips Remaining.' OR (n->>'read')::boolean OR n->>'actor_id'<>sys::text
 THEN RAISE EXCEPTION 'Nudge notification wrong %',n; END IF;
 IF (SELECT action_url FROM notifications WHERE user_id=twin)<>'/hub/messenger?conversation=00000000-0000-4000-8000-0000000000c0' THEN RAISE EXCEPTION 'Agent link not to invoice thread'; END IF;
 IF (SELECT action_url FROM notifications WHERE user_id=kingfish AND type='invoice_reminder' AND title='Invoice Payment Reminder')<>'/hub/messenger?clubId=00000000-0000-4000-8000-000000000099&folder=invoices' THEN RAISE EXCEPTION 'Union payer link wrong'; END IF;
 SELECT to_jsonb(x) INTO n FROM notifications x WHERE user_id=loner;
 IF n->>'title'<>'Unpaid Invoices Flagged' OR n->>'message'<>'Invoice LONE-SOLO: Solo Owes Lone Club 300.00 Chips. Still Unpaid After 5 Days.' OR n->>'action_url'<>'/hub/messenger?clubId=00000000-0000-4000-8000-000000000012&folder=invoices'
 THEN RAISE EXCEPTION 'Standalone flag wrong %',n; END IF;
 SELECT conversation_id INTO v_conv FROM invoice_reminder_conversations WHERE user_id=kingfish;
 IF (SELECT action_url FROM notifications WHERE user_id=kingfish AND title='Unpaid Invoices Flagged')<>'/hub/messenger?conversation='||v_conv THEN RAISE EXCEPTION 'Mixed workspace flag should open the reminder thread'; END IF;
 IF (SELECT count(*) FROM social_conversation_participants WHERE conversation_id=v_conv)<>2
 OR NOT EXISTS(SELECT FROM social_conversation_participants WHERE conversation_id=v_conv AND user_id=sys)
 OR (SELECT group_name FROM social_conversations WHERE id=v_conv)<>'Invoice Reminders'
 OR (SELECT count(DISTINCT conversation_id) FROM invoice_reminder_messages WHERE recipient_id=kingfish)<>1
 THEN RAISE EXCEPTION 'Reminder thread wrong'; END IF;
 IF EXISTS(SELECT FROM social_messages m JOIN invoice_reminder_messages x ON x.message_id=m.id WHERE m.message_type<>'system' OR m.media_metadata->>'kind'<>'invoice_reminder'
  OR jsonb_array_length(m.media_metadata->'items')<>cardinality(x.invoice_ids))
 THEN RAISE EXCEPTION 'Message metadata wrong'; END IF;

 -- Re-running the same day sends nothing new.
 r:=fn_invoice_reminders_tick(t+interval '20 minutes');
 IF r->>'outcome'<>'nothing_due' OR (r->>'messages')::int<>0 OR (SELECT count(*) FROM notifications)<>6 OR (SELECT count(*) FROM invoice_reminder_ledger)<>10
 THEN RAISE EXCEPTION 'Re-run sent again %',r; END IF;
 IF (fn_invoice_reminders_preview(t+interval '1 hour')->>'backlog_seeded')::int<>0 OR jsonb_array_length(fn_invoice_reminders_preview(t+interval '1 hour')->'messages')<>0
 THEN RAISE EXCEPTION 'Preview after run not empty'; END IF;

 -- Club Savage's second invoice is paid in Messenger before its 5 day mark.
 PERFORM fn_accounting_mark_invoices_paid(kingfish,jsonb_build_array(jsonb_build_object('invoice_id','00000000-0000-4000-8000-0000000000b1','operation_id',gen_random_uuid(),'expected_remaining',120.50)));
 UPDATE snap SET receipts=receipts+1;
 -- Three days later: flags for what is still open (never a second nudge), and
 -- the new invoice gets its first nudge.
 r:=fn_invoice_reminders_tick(t+interval '3 days');
 IF r->>'outcome'<>'sent' OR (r->>'flagged_invoices')::int<>3 OR (r->>'nudged_invoices')::int<>1 OR (r->>'seeded_invoices')::int<>0 OR (r->>'messages')::int<>3
 THEN RAISE EXCEPTION 'Day 3 run wrong %',r; END IF;
 IF (SELECT invoice_ids FROM invoice_reminder_messages WHERE recipient_id=kingfish AND stage='flag' AND run_id=(r->>'run_id')::uuid)
  <>ARRAY['00000000-0000-4000-8000-0000000000a1','00000000-0000-4000-8000-0000000000a2','00000000-0000-4000-8000-0000000000a3']::uuid[]
 OR EXISTS(SELECT FROM invoice_reminder_ledger WHERE invoice_id='00000000-0000-4000-8000-0000000000b1' AND stage='flag')
 OR (SELECT count(*) FROM invoice_reminder_messages WHERE stage='nudge' AND recipient_id IN(savage,cohort))<>4
 OR (SELECT count(DISTINCT conversation_id) FROM invoice_reminder_messages WHERE recipient_id=kingfish)<>1
 THEN RAISE EXCEPTION 'Day 3 recipients wrong %',(SELECT jsonb_agg(to_jsonb(m)) FROM invoice_reminder_messages m WHERE run_id=(r->>'run_id')::uuid); END IF;
 IF (SELECT count(*) FROM invoice_reminder_ledger WHERE stage='nudge')<>8 OR (SELECT count(*) FROM invoice_reminder_ledger WHERE stage='flag')<>6 THEN RAISE EXCEPTION 'Ledger counts wrong'; END IF;
 IF fn_invoice_reminders_tick(t+interval '3 days 30 minutes')->>'outcome'<>'nothing_due' THEN RAISE EXCEPTION 'Day 3 re-run sent again'; END IF;

 -- Both reminder deadlines have passed. A fully credited invoice stays out
 -- of reminder history and offers neither party a payment action.
 IF EXISTS(SELECT FROM invoice_reminder_ledger WHERE invoice_id='00000000-0000-4000-8000-0000000000f2') THEN
  RAISE EXCEPTION 'Fully credited invoice generated a reminder';
 END IF;
 IF EXISTS(SELECT FROM unnest(ARRAY[kingfish,savage]) viewer
   CROSS JOIN LATERAL (SELECT fn_messenger_invoice_row(viewer,'00000000-0000-4000-8000-0000000000f2') AS doc) card
   WHERE (doc->>'remaining')::numeric IS DISTINCT FROM 0
    OR (doc->>'nothing_owed')::boolean IS DISTINCT FROM true
    OR (doc->>'can_mark_paid')::boolean IS DISTINCT FROM false) THEN
  RAISE EXCEPTION 'Fully credited invoice presented an amount or payment action';
 END IF;

 -- Disabled switch.
 UPDATE invoice_reminder_settings SET enabled=false;
 IF fn_send_invoice_reminders(t+interval '9 days')->>'outcome'<>'disabled' THEN RAISE EXCEPTION 'Disabled still sent'; END IF;
 UPDATE invoice_reminder_settings SET enabled=true;
END $$;

-- Nothing moved: invoices, bills and credit untouched; the only receipt is
-- the one the fixture recorded itself through Mark as Paid.
DO $$ BEGIN
 IF (SELECT agents FROM snap)<>(SELECT md5(string_agg(t::text,'' ORDER BY t.id)) FROM agents t)
 OR (SELECT bills FROM snap)<>(SELECT md5(string_agg(t::text,'' ORDER BY t.id)) FROM credit_invoices t)
 OR (SELECT receipts FROM snap)<>(SELECT count(*) FROM accounting_received_payments)
 OR (SELECT inv FROM snap)<>(SELECT md5(string_agg(t::text,'' ORDER BY t.id)) FROM settlement_invoices t WHERE t.id<>'00000000-0000-4000-8000-0000000000b1')
 THEN RAISE EXCEPTION 'Reminders moved money or wrote receipts'; END IF;
END $$;
DO $$ BEGIN
 BEGIN PERFORM set_config('test.service','false',true); PERFORM fn_send_invoice_reminders(now()); RAISE EXCEPTION 'Non-engine send'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM set_config('test.service','false',true); PERFORM fn_invoice_reminders_preview(now()); RAISE EXCEPTION 'Non-engine preview'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT 'Unpaid invoice reminders: nudge, flag, consolidation, backlog, window and idempotency tests passed' result;
