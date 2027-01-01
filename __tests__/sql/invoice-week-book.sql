\set ON_ERROR_STOP on
-- Week book, Send Again, running week, twelve weeks and reminder switches (20270101021500 and 20270101021600).
\ir invoice-payment-undone.sql
ALTER TABLE club_members ADD COLUMN IF NOT EXISTS agent_id uuid;
ALTER TABLE accounting_invoice_deliveries ADD COLUMN IF NOT EXISTS notification_id uuid,ADD COLUMN IF NOT EXISTS delivered_at timestamptz DEFAULT now();
ALTER TABLE social_conversations ADD COLUMN IF NOT EXISTS is_group boolean,ADD COLUMN IF NOT EXISTS group_name text,ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS actor_id uuid,ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now();
CREATE TABLE IF NOT EXISTS social_conversation_participants(conversation_id uuid,user_id uuid);
CREATE TABLE ca_club_acct_fact_ct(club_id uuid,stat_date date,user_id uuid,fee numeric,winnings numeric);
CREATE FUNCTION fn_ca_accounting_day(p timestamptz) RETURNS date LANGUAGE sql IMMUTABLE AS $$ SELECT (p AT TIME ZONE 'America/Los_Angeles')::date $$;
CREATE FUNCTION fn_deliver_accounting_invoice(p uuid) RETURNS jsonb LANGUAGE plpgsql AS $$ DECLARE m uuid; v uuid; o uuid; BEGIN
 SELECT c.owner_id INTO o FROM settlement_invoices i JOIN clubs c ON c.id=i.club_id WHERE i.id=p;
 INSERT INTO social_conversations DEFAULT VALUES RETURNING id INTO v; INSERT INTO social_messages(conversation_id,sender_id,content,message_type) VALUES(v,o,'Invoice','invoice') RETURNING id INTO m;
 INSERT INTO accounting_invoice_deliveries(invoice_id,recipient_id,message_id) VALUES(p,o,m); RETURN '{}'; END $$;
\ir invoice-week-book-installed.sql
\ir ../../supabase/migrations/20270101021500_invoice_week_book_and_reminder_switches_schema.sql
\ir ../../supabase/migrations/20270101021600_an_invoice_week_shows_who_got_it_and_what_is_coming.sql

SELECT set_config('test.service','true',false);
DO $$ DECLARE r jsonb; x jsonb; n int; refused int:=0; who uuid; e timestamptz:=fn_union_week_start(now()); s timestamptz; inv uuid:=gen_random_uuid(); old_inv uuid:=gen_random_uuid(); m0 int;
 club uuid:='00000000-0000-4000-8000-000000000010'; un uuid:='00000000-0000-4000-8000-000000000099';
 club_owner uuid:='00000000-0000-4000-8000-000000000001'; union_owner uuid:='00000000-0000-4000-8000-000000000009';
 agent uuid:='00000000-0000-4000-8000-000000000002'; upline uuid:='00000000-0000-4000-8000-000000000003'; sub uuid:='00000000-0000-4000-8000-0000000000b1'; player uuid:='00000000-0000-4000-8000-0000000000b2'; admin_test uuid:='00000000-0000-4000-8000-0000000000ee';
 top uuid; stmt jsonb;
BEGIN
 s:=fn_union_week_start(e-interval '1 day');
 UPDATE club_members SET role='member' WHERE user_id=agent;
 TRUNCATE settlement_invoices,agent_weekly_statement_deliveries,smarter_private.weekly_agent_statements,notifications,agents,credit_invoices CASCADE;
 INSERT INTO union_clubs SELECT un,club WHERE NOT EXISTS(SELECT FROM union_clubs WHERE union_id=un AND club_id=club);
 INSERT INTO profiles(id,display_name,username) VALUES(sub,'Sub','sub'),(player,'Player','player') ON CONFLICT DO NOTHING;
 INSERT INTO agents(id,user_id,club_id,status,role) VALUES(gen_random_uuid(),agent,club,'active','super_agent') RETURNING id INTO top;
 INSERT INTO agents(id,user_id,club_id,status,role,parent_agent_id) VALUES(gen_random_uuid(),sub,club,'active','sub_agent',top);
 INSERT INTO club_members(club_id,user_id,agent_id,is_active,membership_lifecycle_status,status,role) VALUES(club,player,sub,true,'active','active','member');
 INSERT INTO settlement_invoices(id,club_id,invoice_number,invoice_type,net_amount,status,breakdown,due_at,created_at) VALUES
 (inv,club,'U-9','union_weekly_squareup',100,'generated',jsonb_build_object('union_id',un,'direction','club owes union','period_start',s,'period_end',e,'rake_generated',1000,'rakeback_due',900,'players_won',-1000),now()+interval '20 hours',now()-interval '20 hours');
 stmt:=jsonb_build_object('period_start',s,'totals',jsonb_build_object('fees',1000,'poker_net',-1000,'player_rakeback',0),'people',jsonb_build_array(
  jsonb_build_object('user_id',agent,'name','A','role','super_agent','path',jsonb_build_array(agent),'fees',0,'agent_commission',300,'agent_net',200,'agent_gross',300,'sent_to_players',100,'sent_to_agents',0),
  jsonb_build_object('user_id',player,'name','P','role','player','path',jsonb_build_array(agent,sub,player),'fees',1000)));
 INSERT INTO smarter_private.weekly_agent_statements(period_start,period_end,club_id,agent_user_id,statement) VALUES(s,e,club,agent,stmt),(s,e,club,club_owner,stmt),(s,e,club,'00000000-0000-4000-8000-00000000000a',stmt);

 -- The union sees its invoice and every agent; neither was sent, and it may resend only its own.
 r:=fn_invoice_week_book(union_owner,un);
 IF NOT (r->>'is_union')::boolean OR jsonb_array_length(r->'invoices')<>1 OR jsonb_array_length(r->'statements')<>2 OR r->'invoices'->0->'recipients'<>'[]'::jsonb
  OR NOT (r->'invoices'->0->>'can_resend')::boolean OR (r->'statements'->0->>'can_resend')::boolean OR r->'statements'->0->>'sent_at' IS NOT NULL
  OR (r->'statements'->0->>'net_kept')::numeric<>200 THEN RAISE EXCEPTION 'Union book wrong %',r; END IF;
 r:=fn_invoice_week_book(club_owner,club);
 IF (r->>'is_union')::boolean OR jsonb_array_length(r->'invoices')<>0 OR NOT (r->'statements'->0->>'can_resend')::boolean THEN RAISE EXCEPTION 'Club book wrong %',r; END IF;
 FOREACH who IN ARRAY ARRAY[agent,upline,player] LOOP BEGIN PERFORM fn_invoice_week_book(who,club); RAISE EXCEPTION 'Outsider read the book'; EXCEPTION WHEN insufficient_privilege THEN refused:=refused+1; END; END LOOP;
 BEGIN PERFORM fn_invoice_week_book(club_owner,un); RAISE EXCEPTION 'Club read the union'; EXCEPTION WHEN insufficient_privilege THEN refused:=refused+1; END;

 -- Send Again: an undelivered statement is delivered once; the next press within the hour is refused; later it is one new notice, never a second message.
 FOREACH who IN ARRAY ARRAY[union_owner,agent,upline] LOOP BEGIN PERFORM fn_resend_weekly_document(who,'statement',NULL,club,agent,e); RAISE EXCEPTION 'Wrong side sent'; EXCEPTION WHEN insufficient_privilege THEN refused:=refused+1; END; END LOOP;
 x:=fn_resend_weekly_document(club_owner,'statement',NULL,club,agent,e);
 SELECT count(*) INTO n FROM social_messages WHERE media_metadata->>'kind'='agent_weekly_statement' AND media_metadata->>'period_end' IS NOT NULL AND media_metadata->>'agent_user_id'=agent::text AND (media_metadata->>'period_end')::timestamptz=e;
 IF x->>'outcome'<>'delivered' OR n<>1 THEN RAISE EXCEPTION 'First send wrong % %',x,n; END IF;
 BEGIN PERFORM fn_resend_weekly_document(club_owner,'statement',NULL,club,agent,e); RAISE EXCEPTION 'Sent twice in an hour'; EXCEPTION WHEN SQLSTATE 'PT409' THEN refused:=refused+1; END;
 UPDATE weekly_document_resends SET sent_at=now()-interval '2 hours'; SELECT count(*) INTO m0 FROM social_messages;
 x:=fn_resend_weekly_document(club_owner,'statement',NULL,club,agent,e);
 IF x->>'outcome'<>'notified_again' OR (SELECT count(*) FROM social_messages)<>m0 OR (SELECT count(*) FROM notifications WHERE type='agent_weekly_statement' AND user_id=agent)<>2
  OR EXISTS(SELECT FROM notifications WHERE type='agent_weekly_statement' AND action_url IS NULL) THEN RAISE EXCEPTION 'Second send wrong %',x; END IF;
 BEGIN PERFORM fn_resend_weekly_document(club_owner,'statement',NULL,club,club_owner,e); RAISE EXCEPTION 'Owner got an agent statement'; EXCEPTION WHEN SQLSTATE '22023' THEN refused:=refused+1; END;
 BEGIN PERFORM fn_resend_weekly_document(club_owner,'invoice',inv,NULL,NULL,NULL); RAISE EXCEPTION 'Billed club resent its own invoice'; EXCEPTION WHEN insufficient_privilege THEN refused:=refused+1; END;
 x:=fn_resend_weekly_document(union_owner,'invoice',inv,NULL,NULL,NULL);
 IF x->>'outcome'<>'delivered' OR (x->>'people')::int<>1 THEN RAISE EXCEPTION 'Invoice not delivered %',x; END IF;
 -- Opened is the reader's own act.
 r:=fn_invoice_week_book(club_owner,club);
 SELECT z INTO x FROM jsonb_array_elements(r->'statements') z WHERE z->>'agent_user_id'=agent::text;
 IF x->>'sent_at' IS NULL OR x->>'opened_at' IS NOT NULL OR x->>'resent_at' IS NULL THEN RAISE EXCEPTION 'Sent state wrong %',x; END IF;
 INSERT INTO social_message_reads SELECT message_id,agent,now()+interval '1 minute' FROM agent_weekly_statement_deliveries WHERE agent_user_id=agent;
 r:=fn_invoice_week_book(club_owner,club); SELECT z INTO x FROM jsonb_array_elements(r->'statements') z WHERE z->>'agent_user_id'=agent::text;
 IF x->>'opened_at' IS NULL THEN RAISE EXCEPTION 'Opened not shown %',x; END IF;
 -- A test account holding an admin seat in a real club sends nothing and switches nothing.
 INSERT INTO auth.users VALUES(admin_test,'club-create-cert-9@x.invalid') ON CONFLICT DO NOTHING;
 INSERT INTO club_members(club_id,user_id,is_active,membership_lifecycle_status,status,role) SELECT club,admin_test,true,'active','active','admin' WHERE NOT EXISTS(SELECT FROM club_members WHERE club_id=club AND user_id=admin_test AND role='admin');
 BEGIN PERFORM fn_resend_weekly_document(admin_test,'statement',NULL,club,agent,e); RAISE EXCEPTION 'Test account sent'; EXCEPTION WHEN insufficient_privilege THEN refused:=refused+1; END;
 BEGIN PERFORM fn_set_invoice_reminders(admin_test,club,club,false); RAISE EXCEPTION 'Test account switched'; EXCEPTION WHEN insufficient_privilege THEN refused:=refused+1; END;

 -- This week so far: a player two levels down counts once for each agent above, and the estimate is result plus the usual rakeback share.
 INSERT INTO ca_club_acct_fact_ct VALUES(club,fn_ca_accounting_day(now()),player,50,-200),(club,fn_ca_accounting_day(now()),agent,10,20),(club,fn_ca_accounting_day(e)-1,player,999,999);
 r:=fn_invoice_running_week(club_owner,club);
 SELECT z INTO x FROM jsonb_array_elements(r->'agents'->'list') z WHERE z->>'agent_user_id'=agent::text;
 IF (x->>'rake')::numeric<>60 OR (x->>'people')::int<>2 OR (x->>'win_loss')::numeric<>-180 THEN RAISE EXCEPTION 'Tree wrong %',r; END IF;
 IF (r->'clubs'->0->>'estimate')::numeric<>-180+54 OR r->'clubs'->0->>'direction'<>'owes_union' OR (r->>'final')::boolean THEN RAISE EXCEPTION 'Estimate wrong %',r; END IF;
 IF NOT EXISTS(SELECT FROM jsonb_array_elements(r->'flags') f WHERE f->>'kind'='agent_gone') THEN RAISE EXCEPTION 'Missing agent not flagged %',r; END IF;
 x:=fn_invoice_running_week(agent,club,agent); IF (x->'agent'->>'rake')::numeric<>60 THEN RAISE EXCEPTION 'Agent week wrong %',x; END IF;
 BEGIN PERFORM fn_invoice_running_week(sub,club,agent); RAISE EXCEPTION 'Sub read upline'; EXCEPTION WHEN insufficient_privilege THEN refused:=refused+1; END;
 BEGIN PERFORM fn_invoice_running_week(agent,club); RAISE EXCEPTION 'Agent read club'; EXCEPTION WHEN insufficient_privilege THEN refused:=refused+1; END;

 -- Twelve weeks: the same invoice is money in for the union and money out for the club.
 IF (fn_invoice_history(union_owner,un)->'weeks'->0->>'net')::numeric<>100 OR (fn_invoice_history(club_owner,club)->'weeks'->0->>'net')::numeric<>-100
  OR (fn_invoice_history(agent,club,agent)->'weeks'->0->>'net')::numeric<>200 THEN RAISE EXCEPTION 'History wrong'; END IF;

 -- Reminders: the day-before one is off until switched on; a muted club gets none; the 5 day flag to the issuer stays.
 INSERT INTO club_members(club_id,user_id,is_active,membership_lifecycle_status,status,role) SELECT club,club_owner,true,'active','active','owner' WHERE NOT EXISTS(SELECT FROM club_members WHERE club_id=club AND user_id=club_owner AND role='owner');
 IF EXISTS(SELECT FROM fn_invoice_reminders_due(now())) THEN RAISE EXCEPTION 'Day-before reminder is on'; END IF;
 UPDATE invoice_reminder_settings SET before_due_enabled=true;
 IF NOT EXISTS(SELECT FROM fn_invoice_reminders_due(now()) d WHERE d.stage='before_due' AND d.recipient_id=club_owner) THEN RAISE EXCEPTION 'Day-before reminder missing'; END IF;
 IF EXISTS(SELECT FROM fn_invoice_reminders_due(now()) d WHERE d.stage<>'before_due') THEN RAISE EXCEPTION 'Early nudge'; END IF;
 PERFORM fn_set_invoice_reminders(union_owner,un,club,false);
 IF EXISTS(SELECT FROM fn_invoice_reminders_due(now())) OR EXISTS(SELECT FROM fn_invoice_reminders_due(now()+interval '40 hours')) THEN RAISE EXCEPTION 'Muted club reminded'; END IF;
 IF (SELECT string_agg(DISTINCT d.stage,',') FROM fn_invoice_reminders_due(now()+interval '5 days') d)<>'flag' THEN RAISE EXCEPTION 'Issuer flag lost'; END IF;
 BEGIN PERFORM fn_set_invoice_reminders(club_owner,un,club,true); RAISE EXCEPTION 'Billed club switched'; EXCEPTION WHEN insufficient_privilege THEN refused:=refused+1; END;
 PERFORM fn_set_invoice_reminders(union_owner,un,club,true);
 IF NOT EXISTS(SELECT FROM fn_invoice_reminders_due(now()+interval '40 hours') d WHERE d.stage='nudge') THEN RAISE EXCEPTION 'Nudge lost'; END IF;
 IF extract(hour FROM now() AT TIME ZONE 'America/Chicago') NOT IN(4,5) THEN
  r:=fn_send_invoice_reminders(now()); IF (r->>'messages')::int<>1 OR NOT EXISTS(SELECT FROM notifications WHERE type='invoice_reminder' AND title='Invoice Due Soon' AND action_url IS NOT NULL) THEN RAISE EXCEPTION 'Day-before send wrong %',r; END IF;
  r:=fn_send_invoice_reminders(now()); IF (r->>'messages')::int<>0 THEN RAISE EXCEPTION 'Reminded twice'; END IF;
 END IF;
 IF refused<>15 THEN RAISE EXCEPTION 'Expected 15 refusals, got %',refused; END IF;
END $$;
SELECT 'Week book, Send Again, running week, history and reminder switches passed' result;
-- The migration that switched the day before reminder on does exactly that, and twice is harmless.
UPDATE invoice_reminder_settings SET before_due_enabled=false;
\ir ../../supabase/migrations/20270101040500_the_day_before_reminder_is_on.sql
\ir ../../supabase/migrations/20270101040500_the_day_before_reminder_is_on.sql
