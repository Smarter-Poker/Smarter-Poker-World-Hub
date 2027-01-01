-- Tier 3. Owner, 2026-12-31: a delivery list with Send Again, a look at the week before it is billed,
-- twelve weeks side by side, one book for the whole week, and a reminder switch for each club.
-- 53 agents went without a statement for the week of Dec 21 and nobody could see it: delivery was
-- written down and never shown. Every figure is read from the issued invoice, the stored statement or
-- the daily club facts (which equal the issued invoices to the cent for the last 12). Nothing here
-- moves a chip, changes a balance or sends anything by itself. The day-before reminder stays OFF.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
DO $pre$ BEGIN
 IF to_regclass('public.weekly_document_resends') IS NULL THEN RAISE EXCEPTION 'Install 20270101021500 first'; END IF;
 IF md5(pg_get_functiondef('public.fn_deliver_agent_weekly_statements(timestamptz)'::regprocedure))<>'e90c3d752759f4e4e9ab988a9e23088a' THEN RAISE EXCEPTION 'fn_deliver_agent_weekly_statements is not the definition this was written against'; END IF;
 IF md5(pg_get_functiondef('public.fn_invoice_reminder_body(text,jsonb)'::regprocedure))<>'94dfe46cd9f52b9f23c9bfdd4aa63c3f' THEN RAISE EXCEPTION 'fn_invoice_reminder_body is not the definition this was written against'; END IF;
 IF md5(pg_get_functiondef('public.fn_invoice_reminders_due(timestamptz)'::regprocedure))<>'3436c6a7c9ba7c6e387a67a0ebb48f85' THEN RAISE EXCEPTION 'fn_invoice_reminders_due is not the definition this was written against'; END IF;
 IF md5(pg_get_functiondef('public.fn_send_invoice_reminders(timestamptz)'::regprocedure))<>'bdf3cdaf9b96525032606ac9b6a55f8f' THEN RAISE EXCEPTION 'fn_send_invoice_reminders is not the definition this was written against'; END IF;
END $pre$;

CREATE FUNCTION smarter_private.send_agent_weekly_statement(p_agent uuid,p_club uuid,p_start timestamptz,p_end timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $function$
-- The one writer of a statement message: Monday's run and Send Again both call it,
-- so a statement sent by hand is word for word the one Monday sends.
DECLARE b jsonb; v_sender uuid; v_page uuid; v_conv uuid; v_msg uuid; v_note uuid; v_body text; v_head text; v_meta jsonb; v_week text;
BEGIN
 v_week:=to_char(p_start AT TIME ZONE 'America/Chicago','Mon FMDD')||' To '
  ||to_char((p_end-interval '1 day') AT TIME ZONE 'America/Chicago','Mon FMDD, YYYY');
 b:=public.fn_agent_weekly_statement_build(p_agent,p_club,p_end);
 SELECT c.owner_id INTO v_sender FROM public.clubs c WHERE c.id=p_club;
 -- Every agent at every level gets a statement every week, a zero week included
 -- (owner, 2026-12-31). The club owner reads the club's own statement instead.
 IF b IS NULL OR (b->>'is_club_owner')::boolean
  OR v_sender IS NULL OR v_sender=p_agent THEN RETURN jsonb_build_object('outcome','not_due'); END IF;
 SELECT p.id INTO v_page FROM public.social_pages p WHERE p.linked_entity_type='club' AND p.linked_entity_id=p_club::text ORDER BY p.id LIMIT 1;
 -- Same private conversation as the agent's Monday invoice from this club.
 v_conv:=smarter_private.private_accounting_conversation(p_club,'club',p_club,v_sender,p_agent,b->'club'->>'name',v_page);
 v_head:=public.fn_agent_statement_headline(b);
 v_body:='Weekly Statement · '||(b->'club'->>'name')||E'\n'||'Week Of '||v_week||E'\n'||v_head
  ||CASE WHEN b->'bottom_line'->>'number' IS NOT NULL THEN E'\n'||CASE WHEN b->'bottom_line'->>'document'='invoice' THEN 'Invoice ' ELSE 'Receipt ' END
    ||(b->'bottom_line'->>'number') ELSE '' END
  ||E'\nTotal Rake: '||to_char(coalesce((b->'totals'->>'total_rake')::numeric,0),'FM999,999,999,990.00')
  ||E'\nYour Rakeback: '||to_char(coalesce((b->'totals'->>'rakeback_earned')::numeric,0),'FM999,999,999,990.00')
  ||E'\nPlayers Rakeback Paid: '||to_char(coalesce((b->'totals'->>'players_rakeback_paid')::numeric,0),'FM999,999,999,990.00')
  ||E'\nNet You Keep: '||to_char(coalesce((b->'totals'->>'net_kept')::numeric,0),'FM999,999,999,990.00');
 v_meta:=jsonb_build_object('kind','agent_weekly_statement','version',1,'club_id',p_club,'club_name',b->'club'->>'name',
  'agent_user_id',p_agent,'period_start',p_start,'period_end',p_end,'headline',v_head);
 INSERT INTO public.social_messages(conversation_id,sender_id,content,message_type,media_metadata)
  VALUES(v_conv,v_sender,v_body,'text',v_meta) RETURNING id INTO v_msg;
 UPDATE public.social_conversations SET last_message_at=now(),last_message_preview=left(v_body,100),updated_at=now() WHERE id=v_conv;
 v_meta:=v_meta||jsonb_build_object('conversation_id',v_conv,'conversationId',v_conv,'message_id',v_msg);
 -- A week with nothing in it is delivered quietly: the statement is there to
 -- read, with no alert, no push and no red count (owner, 2026-12-31).
 v_note:=NULL;
 IF (b->>'has_activity')::boolean THEN
  INSERT INTO public.notifications(user_id,type,title,message,data,read,action_url,metadata)
   VALUES(p_agent,'agent_weekly_statement','Weekly Statement · '||(b->'club'->>'name'),v_head||' · Week Of '||v_week,
    v_meta,false,'/hub/messenger?conversation='||v_conv::text,v_meta) RETURNING id INTO v_note;
 ELSE
  INSERT INTO public.social_message_reads(message_id,user_id,read_at) VALUES(v_msg,p_agent,now()) ON CONFLICT(message_id,user_id) DO NOTHING;
 END IF;
 INSERT INTO public.agent_weekly_statement_deliveries(agent_user_id,club_id,period_start,period_end,conversation_id,message_id,notification_id,bottom_line)
  VALUES(p_agent,p_club,p_start,p_end,v_conv,v_msg,v_note,b->'bottom_line');
  RETURN jsonb_build_object('outcome',CASE WHEN v_note IS NULL THEN 'quiet' ELSE 'sent' END,'message_id',v_msg,'conversation_id',v_conv);
END $function$;

CREATE OR REPLACE FUNCTION public.fn_deliver_agent_weekly_statements(p_now timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_now timestamptz:=coalesce(p_now,clock_timestamp()); v_start timestamptz; v_end timestamptz; v_result jsonb;
 rec record; b jsonb; v_sent int:=0; v_skipped int:=0; v_failed int:=0; v_already int:=0; v_quiet int:=0; v_errors jsonb:='[]'::jsonb;
BEGIN
 IF NOT public.fn_caller_is_engine() THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 IF NOT public.fn_agent_statement_window_open(v_now) THEN
  RETURN jsonb_build_object('success',true,'skipped','outside_window','checked_at',v_now);
 END IF;
 v_end:=public.fn_union_week_start(v_now);
 v_start:=public.fn_union_prev_week_start(v_now);
 IF NOT pg_try_advisory_xact_lock(hashtextextended('agent-weekly-statements:'||extract(epoch FROM v_end)::text,0)) THEN
  RETURN jsonb_build_object('success',true,'skipped','busy','period_end',v_end);
 END IF;
 INSERT INTO public.agent_weekly_statement_runs AS r(period_end,period_start,attempts,last_attempt_at)
 VALUES(v_end,v_start,1,v_now)
 ON CONFLICT(period_end) DO UPDATE SET attempts=r.attempts+1,last_attempt_at=v_now;
 IF NOT EXISTS(SELECT FROM smarter_private.weekly_agent_statement_runs r WHERE r.period_end=v_end) THEN
  v_result:=jsonb_build_object('success',true,'skipped','statements_not_ready','period_end',v_end);
  UPDATE public.agent_weekly_statement_runs SET last_result=v_result WHERE period_end=v_end;
  RETURN v_result;
 END IF;
 IF EXISTS(SELECT FROM public.weekly_accounting_payout_pauses p WHERE p.period_end=v_end AND p.phase<>'released' AND p.expires_at>v_now) THEN
  v_result:=jsonb_build_object('success',true,'skipped','payout_paused','period_end',v_end);
  UPDATE public.agent_weekly_statement_runs SET last_result=v_result WHERE period_end=v_end;
  RETURN v_result;
 END IF;
 FOR rec IN SELECT st.agent_user_id,st.club_id FROM smarter_private.weekly_agent_statements st
  WHERE st.period_end=v_end ORDER BY st.club_id,st.agent_user_id LOOP
  IF EXISTS(SELECT FROM public.agent_weekly_statement_deliveries d WHERE d.agent_user_id=rec.agent_user_id
   AND d.club_id=rec.club_id AND d.period_end=v_end) THEN v_already:=v_already+1; CONTINUE; END IF;
  BEGIN
   b:=smarter_private.send_agent_weekly_statement(rec.agent_user_id,rec.club_id,v_start,v_end);
   IF b->>'outcome'='not_due' THEN v_skipped:=v_skipped+1; CONTINUE; END IF;
   IF b->>'outcome'='quiet' THEN v_quiet:=v_quiet+1; END IF;
   v_sent:=v_sent+1;
  EXCEPTION WHEN OTHERS THEN
   v_failed:=v_failed+1;
   v_errors:=v_errors||jsonb_build_array(jsonb_build_object('agent_user_id',rec.agent_user_id,'club_id',rec.club_id,'error',left(SQLERRM,300)));
  END;
 END LOOP;
 v_result:=jsonb_build_object('success',true,'period_start',v_start,'period_end',v_end,'sent',v_sent,'sent_quietly',v_quiet,'already_sent',v_already,
  'skipped',v_skipped,'failed',v_failed,'errors',v_errors);
 UPDATE public.agent_weekly_statement_runs SET last_result=v_result,
  completed_at=CASE WHEN v_failed=0 THEN coalesce(completed_at,v_now) END WHERE period_end=v_end;
 RETURN v_result;
END $function$;

CREATE OR REPLACE FUNCTION public.fn_invoice_reminders_due(p_at timestamp with time zone)
 RETURNS TABLE(stage text, invoice_id uuid, recipient_id uuid, seed_only boolean, item jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE v_sender uuid; v_before boolean; v_early boolean; c record; r jsonb; v_payers uuid[]; v_flag uuid; v_union uuid; v_base jsonb; v_link_club uuid; v_person uuid;
 v_nudged boolean; v_flagged boolean; v_old boolean; v_conv uuid;
BEGIN
 IF NOT public.fn_caller_is_engine() THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 IF p_at IS NULL THEN RAISE EXCEPTION 'Time required' USING ERRCODE='22023'; END IF;
 SELECT s.system_sender_id,s.before_due_enabled INTO v_sender,v_before FROM public.invoice_reminder_settings s WHERE s.id;
 FOR c IN
  SELECT i.id,i.club_id,i.created_at,i.source_credit_invoice_id,i.due_at,
   EXISTS(SELECT FROM public.invoice_reminder_ledger l WHERE l.invoice_id=i.id AND l.stage='before_due') AS before_sent,
   -- A club's reminders can be switched off. The 5 day flag to the issuer stays on.
   EXISTS(SELECT FROM public.invoice_reminder_club_switches w WHERE w.club_id=i.club_id AND NOT w.reminders_on
    AND w.invoice_kind=CASE WHEN i.source_credit_invoice_id IS NULL THEN 'union' ELSE 'credit' END) AS muted,
   nullif(i.breakdown->>'union_id','')::uuid AS union_id,i.breakdown->>'direction' AS direction,
   EXISTS(SELECT FROM public.invoice_reminder_ledger l WHERE l.invoice_id=i.id AND l.stage='nudge') AS nudged,
   EXISTS(SELECT FROM public.invoice_reminder_ledger l WHERE l.invoice_id=i.id AND l.stage='flag') AS flagged
  FROM public.settlement_invoices i
  WHERE i.created_at IS NOT NULL AND (i.created_at<=p_at-interval '48 hours'
    OR (v_before AND i.due_at>p_at AND i.due_at<=p_at+interval '24 hours'))
   AND i.status IS DISTINCT FROM 'cancelled'
   AND ((i.invoice_type='union_weekly_squareup' AND i.club_id IS DISTINCT FROM nullif(i.breakdown->>'union_id','')::uuid)
    OR i.source_credit_invoice_id IS NOT NULL)
  ORDER BY i.created_at,i.invoice_number,i.id
 LOOP
  v_early:=c.created_at>p_at-interval '48 hours'; v_nudged:=c.nudged OR v_early; v_flagged:=c.flagged; v_old:=c.created_at<=p_at-interval '5 days';
  CONTINUE WHEN v_nudged AND (v_flagged OR NOT v_old) AND NOT (v_early AND NOT c.before_sent);
  CONTINUE WHEN c.muted AND NOT (v_old AND NOT v_flagged);
  r:=public.fn_messenger_invoice_row(v_sender,c.id);
  CONTINUE WHEN r IS NULL OR coalesce((r->>'nothing_owed')::boolean,true) OR coalesce((r->>'remaining')::numeric,0)<=0
   OR coalesce(r->>'status','') NOT IN('unpaid','partial','overdue');
  v_base:=jsonb_build_object('invoice_id',c.id,'number',r->>'number','kind',r->>'kind','title',r->>'title',
   'payer_name',r->>'payer_name','payee_name',r->>'payee_name','remaining',(r->>'remaining')::numeric,'status',r->>'status',
   'period_start',r->'period_start','period_end',r->'period_end','due_at',r->'due_at','issued_at',c.created_at);
  -- Who owes it.
  IF r->>'kind'='credit' THEN
   SELECT array_agg(a.user_id) INTO v_payers FROM public.credit_invoices ci JOIN public.agents a ON a.id=ci.agent_id
    WHERE ci.id=c.source_credit_invoice_id AND a.user_id IS NOT NULL;
  ELSIF c.direction='union owes club' THEN
   SELECT array_agg(u.owner_id) INTO v_payers FROM public.unions u WHERE u.id=c.union_id AND u.owner_id IS NOT NULL;
  ELSE
   SELECT array_agg(DISTINCT m.user_id ORDER BY m.user_id) INTO v_payers FROM public.club_members m
    WHERE m.club_id=c.club_id AND m.is_active AND m.membership_lifecycle_status='active'
     AND m.status IN('active','approved') AND m.role IN('owner','co_owner') AND m.user_id IS NOT NULL;
   IF coalesce(cardinality(v_payers),0)=0 THEN
    SELECT array_agg(cl.owner_id) INTO v_payers FROM public.clubs cl WHERE cl.id=c.club_id AND cl.owner_id IS NOT NULL;
   END IF;
  END IF;
  IF (NOT v_nudged OR v_early) AND NOT c.muted THEN
   IF v_old AND NOT v_early THEN
    stage:=CASE WHEN v_early THEN 'before_due' ELSE 'nudge' END; invoice_id:=c.id; recipient_id:=NULL; seed_only:=true; item:=v_base; RETURN NEXT;
   ELSIF coalesce(cardinality(v_payers),0)=0 THEN
    stage:=CASE WHEN v_early THEN 'before_due' ELSE 'nudge' END; invoice_id:=c.id; recipient_id:=NULL; seed_only:=false; item:=v_base; RETURN NEXT;
   ELSE
    FOREACH v_person IN ARRAY v_payers LOOP
     v_conv:=NULL;
     IF r->>'kind'='credit' THEN
      SELECT m.conversation_id INTO v_conv FROM public.accounting_invoice_deliveries d JOIN public.social_messages m ON m.id=d.message_id
       WHERE d.invoice_id=c.id AND d.recipient_id=v_person ORDER BY m.created_at DESC LIMIT 1;
      v_link_club:=c.club_id;
     ELSIF c.direction='union owes club' THEN v_link_club:=c.union_id;
     ELSE v_link_club:=c.club_id; END IF;
     stage:=CASE WHEN v_early THEN 'before_due' ELSE 'nudge' END; invoice_id:=c.id; recipient_id:=v_person; seed_only:=false;
     item:=v_base||jsonb_build_object('link_club_id',v_link_club,'link_conversation_id',v_conv); RETURN NEXT;
    END LOOP;
   END IF;
  END IF;
  -- Who is flagged at 5 days.
  IF v_old AND NOT v_flagged THEN
   v_flag:=NULL;
   IF r->>'kind'='union' THEN
    SELECT u.owner_id INTO v_flag FROM public.unions u WHERE u.id=c.union_id;
    v_link_club:=c.union_id;
   ELSE
    SELECT cl.union_id INTO v_union FROM public.clubs cl WHERE cl.id=c.club_id;
    IF v_union IS NOT NULL THEN SELECT u.owner_id INTO v_flag FROM public.unions u WHERE u.id=v_union; END IF;
    IF v_flag IS NULL THEN SELECT cl.owner_id INTO v_flag FROM public.clubs cl WHERE cl.id=c.club_id; END IF;
    v_link_club:=c.club_id;
   END IF;
   stage:='flag'; invoice_id:=c.id; recipient_id:=v_flag; seed_only:=false;
   item:=v_base||jsonb_build_object('link_club_id',v_link_club,'link_conversation_id',NULL); RETURN NEXT;
  END IF;
 END LOOP;
END $function$;

CREATE OR REPLACE FUNCTION public.fn_invoice_reminder_body(p_stage text, p_items jsonb)
 RETURNS text
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE n integer:=jsonb_array_length(p_items); v_lines text; v_total numeric;
BEGIN
 SELECT string_agg('Invoice '||coalesce(x.i->>'number','Not Numbered')
   ||E'\n'||coalesce(x.i->>'payer_name','Payer')||' Owes '||coalesce(x.i->>'payee_name','Payee')
   ||E'\nRemaining: '||public.fn_invoice_reminder_chips((x.i->>'remaining')::numeric)
   ||coalesce(E'\nWeek: '||public.fn_invoice_reminder_week((x.i->>'period_start')::timestamptz,(x.i->>'period_end')::timestamptz),'')
   ||E'\nIssued: '||public.fn_invoice_reminder_time((x.i->>'issued_at')::timestamptz),E'\n\n' ORDER BY x.o)
  INTO v_lines FROM jsonb_array_elements(p_items) WITH ORDINALITY x(i,o) WHERE x.o<=30;
 SELECT sum((i->>'remaining')::numeric) INTO v_total FROM jsonb_array_elements(p_items) i;
 RETURN CASE WHEN p_stage='before_due' THEN 'Invoice Due Soon'||E'\n'
   ||CASE WHEN n=1 THEN 'This Invoice Is Due Within 24 Hours.' ELSE 'These '||n||' Invoices Are Due Within 24 Hours.' END
  WHEN p_stage='nudge' THEN 'Invoice Payment Reminder'||E'\n'
   ||CASE WHEN n=1 THEN 'This Invoice Has Been Open For More Than 48 Hours.' ELSE 'These '||n||' Invoices Have Been Open For More Than 48 Hours.' END
  ELSE 'Unpaid Invoices Flagged'||E'\n'
   ||CASE WHEN n=1 THEN 'This Invoice Is Still Unpaid 5 Days After It Was Issued.' ELSE 'These '||n||' Invoices Are Still Unpaid 5 Days After They Were Issued.' END
  END
  ||E'\n\n'||v_lines
  ||CASE WHEN n>30 THEN E'\n\nPlus '||(n-30)||' More In Outstanding Invoices.' ELSE '' END
  ||E'\n\nTotal Remaining: '||public.fn_invoice_reminder_chips(v_total)
  ||E'\n'||CASE WHEN p_stage IN('before_due','nudge') THEN 'Tap An Invoice To Open It. The Receiver Confirms Payment With Mark As Paid.'
   ELSE 'Tap An Invoice To Open Outstanding Invoices, Where Mark As Paid Records A Payment.' END;
END $function$;

CREATE OR REPLACE FUNCTION public.fn_send_invoice_reminders(p_at timestamp with time zone DEFAULT now())
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_settings public.invoice_reminder_settings%ROWTYPE; v_run uuid; v_due jsonb; v_claimed jsonb:='[]'::jsonb; g record; m record;
 v_hour integer; v_nudged integer:=0; v_flagged integer:=0; v_seeded integer:=0; v_messages integer:=0;
 v_conv uuid; v_msg uuid; v_note uuid; v_body text; v_title text; v_text text; v_url text; v_links text[]; v_total numeric; v_n integer;
BEGIN
 IF NOT public.fn_caller_is_engine() THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 IF p_at IS NULL THEN RAISE EXCEPTION 'Time required' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('invoice-unpaid-reminders',0));
 SELECT * INTO v_settings FROM public.invoice_reminder_settings WHERE id;
 v_hour:=extract(hour FROM p_at AT TIME ZONE 'America/Chicago')::integer;
 IF v_hour IN(4,5) THEN
  INSERT INTO public.invoice_reminder_runs(as_of,outcome) VALUES(p_at,'maintenance_window') RETURNING id INTO v_run;
  RETURN jsonb_build_object('success',true,'outcome','maintenance_window','run_id',v_run,'messages',0);
 END IF;
 IF v_settings.id IS NULL OR NOT v_settings.enabled THEN
  INSERT INTO public.invoice_reminder_runs(as_of,outcome) VALUES(p_at,'disabled') RETURNING id INTO v_run;
  RETURN jsonb_build_object('success',true,'outcome','disabled','run_id',v_run,'messages',0);
 END IF;
 INSERT INTO public.invoice_reminder_runs(as_of,outcome) VALUES(p_at,'nothing_due') RETURNING id INTO v_run;
 SELECT coalesce(jsonb_agg(to_jsonb(d)),'[]'::jsonb) INTO v_due FROM public.fn_invoice_reminders_due(p_at) d;
 FOR g IN
  SELECT x->>'stage' AS stage,(x->>'invoice_id')::uuid AS invoice_id,bool_or((x->>'seed_only')::boolean) AS seed,
   coalesce(array_agg(DISTINCT (x->>'recipient_id')::uuid) FILTER (WHERE x->>'recipient_id' IS NOT NULL),'{}') AS recipients,
   min((x->'item'->>'remaining')::numeric) AS remaining
  FROM jsonb_array_elements(v_due) x GROUP BY 1,2 ORDER BY 1,2
 LOOP
  INSERT INTO public.invoice_reminder_ledger(invoice_id,stage,delivery,recipient_ids,remaining,run_id)
  VALUES(g.invoice_id,g.stage,CASE WHEN g.seed THEN 'seeded_backlog' WHEN cardinality(g.recipients)=0 THEN 'no_recipient' ELSE 'sent' END,
   CASE WHEN g.seed THEN '{}'::uuid[] ELSE g.recipients END,g.remaining,v_run)
  ON CONFLICT DO NOTHING;
  IF FOUND THEN
   IF g.seed THEN v_seeded:=v_seeded+1;
   ELSE
    v_claimed:=v_claimed||jsonb_build_array(jsonb_build_object('stage',g.stage,'invoice_id',g.invoice_id));
    IF g.stage IN('before_due','nudge') THEN v_nudged:=v_nudged+1; ELSE v_flagged:=v_flagged+1; END IF;
   END IF;
  END IF;
 END LOOP;
 FOR m IN
  SELECT x->>'stage' AS stage,(x->>'recipient_id')::uuid AS recipient,
   jsonb_agg(x->'item' ORDER BY (x->'item'->>'issued_at')::timestamptz,x->'item'->>'number') AS items
  FROM jsonb_array_elements(v_due) x
  WHERE x->>'recipient_id' IS NOT NULL AND NOT (x->>'seed_only')::boolean
   AND v_claimed @> jsonb_build_array(jsonb_build_object('stage',x->>'stage','invoice_id',x->>'invoice_id'))
   AND (x->>'recipient_id')::uuid IS DISTINCT FROM v_settings.system_sender_id
  GROUP BY 1,2 ORDER BY 1,2
 LOOP
  v_n:=jsonb_array_length(m.items);
  SELECT sum((i->>'remaining')::numeric),array_agg(DISTINCT public.fn_invoice_reminder_link(i)) INTO v_total,v_links FROM jsonb_array_elements(m.items) i;
  v_body:=public.fn_invoice_reminder_body(m.stage,m.items);
  v_conv:=public.fn_invoice_reminder_conversation(m.recipient,v_settings.system_sender_id);
  INSERT INTO public.social_messages(conversation_id,sender_id,content,message_type,media_metadata)
  VALUES(v_conv,v_settings.system_sender_id,v_body,'system',jsonb_build_object('kind','invoice_reminder','stage',m.stage,
   'run_id',v_run,'total_remaining',v_total,'items',m.items))
  RETURNING id INTO v_msg;
  UPDATE public.social_conversations SET last_message_at=now(),last_message_preview=left(v_body,100),updated_at=now() WHERE id=v_conv;
  v_url:=CASE WHEN cardinality(v_links)=1 THEN v_links[1] ELSE '/hub/messenger?conversation='||v_conv END;
  v_title:=CASE WHEN m.stage='before_due' THEN 'Invoice Due Soon' WHEN m.stage='nudge' THEN 'Invoice Payment Reminder' ELSE 'Unpaid Invoices Flagged' END;
  v_text:=CASE WHEN v_n=1 THEN 'Invoice '||coalesce(m.items->0->>'number','')||': '||coalesce(m.items->0->>'payer_name','Payer')||' Owes '
    ||coalesce(m.items->0->>'payee_name','Payee')||' '||public.fn_invoice_reminder_chips(v_total)
    ||CASE WHEN m.stage='before_due' THEN '. Due Within 24 Hours.' WHEN m.stage='nudge' THEN '. Open For More Than 48 Hours.' ELSE '. Still Unpaid After 5 Days.' END
   ELSE v_n||' Invoices '||CASE WHEN m.stage='before_due' THEN 'Due Within 24 Hours' WHEN m.stage='nudge' THEN 'Open For More Than 48 Hours' ELSE 'Still Unpaid After 5 Days' END
    ||'. '||public.fn_invoice_reminder_chips(v_total)||' Remaining.' END;
  INSERT INTO public.notifications(user_id,type,title,message,data,read,action_url,metadata,actor_id)
  VALUES(m.recipient,'invoice_reminder',v_title,v_text,
   jsonb_build_object('kind','invoice_reminder','stage',m.stage,'conversation_id',v_conv,'conversationId',v_conv,'message_id',v_msg,
    'invoice_ids',(SELECT jsonb_agg(i->'invoice_id') FROM jsonb_array_elements(m.items) i),
    'invoice_numbers',(SELECT jsonb_agg(i->'number') FROM jsonb_array_elements(m.items) i),
    'club_id',CASE WHEN cardinality(v_links)=1 THEN m.items->0->'link_club_id' END,'total_remaining',v_total),
   false,v_url,jsonb_build_object('kind','invoice_reminder','stage',m.stage),v_settings.system_sender_id)
  RETURNING id INTO v_note;
  INSERT INTO public.invoice_reminder_messages(run_id,stage,recipient_id,conversation_id,message_id,notification_id,invoice_ids)
  VALUES(v_run,m.stage,m.recipient,v_conv,v_msg,v_note,(SELECT array_agg((i->>'invoice_id')::uuid) FROM jsonb_array_elements(m.items) i));
  v_messages:=v_messages+1;
 END LOOP;
 UPDATE public.invoice_reminder_runs SET outcome=CASE WHEN v_messages>0 THEN 'sent' ELSE 'nothing_due' END,
  nudged_invoices=v_nudged,flagged_invoices=v_flagged,seeded_invoices=v_seeded,messages=v_messages WHERE id=v_run;
 RETURN jsonb_build_object('success',true,'outcome',CASE WHEN v_messages>0 THEN 'sent' ELSE 'nothing_due' END,'run_id',v_run,
  'nudged_invoices',v_nudged,'flagged_invoices',v_flagged,'seeded_invoices',v_seeded,'messages',v_messages);
END $function$;

CREATE FUNCTION smarter_private.invoice_club_manager(p_user uuid,p_club uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $function$
 SELECT EXISTS(SELECT FROM public.clubs c WHERE c.id=p_club AND c.owner_id=p_user)
  OR EXISTS(SELECT FROM public.club_members m WHERE m.club_id=p_club AND m.user_id=p_user AND m.is_active AND m.membership_lifecycle_status='active'
   AND m.status IN('active','approved') AND m.role IN('owner','co_owner','admin'))
$function$;

CREATE FUNCTION smarter_private.invoice_scope(p_user uuid,p_scope uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $function$
-- One answer to "what may this person read here": a union's overseer reads every member
-- club, a club's manager reads that club. Anyone else is refused.
DECLARE v_union boolean; v_clubs uuid[];
BEGIN
 IF NOT public.fn_caller_is_engine() OR p_user IS NULL THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 IF p_scope IS NULL THEN RAISE EXCEPTION 'Club required' USING ERRCODE='22023'; END IF;
 v_union:=EXISTS(SELECT FROM public.unions u WHERE u.id=p_scope) AND public.fn_is_union_overseer(p_scope,p_user);
 IF v_union THEN SELECT coalesce(array_agg(uc.club_id ORDER BY uc.club_id),'{}') INTO v_clubs FROM public.union_clubs uc WHERE uc.union_id=p_scope;
 ELSIF smarter_private.invoice_club_manager(p_user,p_scope) THEN v_clubs:=ARRAY[p_scope];
 ELSE RAISE EXCEPTION 'Only The Union Or The Club That Issued These May Read Them' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('is_union',v_union,'clubs',to_jsonb(v_clubs));
END $function$;

CREATE FUNCTION public.fn_invoice_week_book(p_user uuid,p_scope uuid,p_period_end timestamptz DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $function$
-- Every document of one closed week: what it says, who was sent it, and whether they opened it.
DECLARE v_scope jsonb:=smarter_private.invoice_scope(p_user,p_scope); v_union boolean:=(v_scope->>'is_union')::boolean;
 v_clubs uuid[]:=ARRAY(SELECT x::uuid FROM jsonb_array_elements_text(v_scope->'clubs') x);
 v_end timestamptz:=public.fn_union_week_start(coalesce(p_period_end,now())); v_start timestamptz; v_docs jsonb; v_st jsonb; v_sw jsonb;
BEGIN
 IF v_end>now() THEN RAISE EXCEPTION 'That Week Has Not Closed' USING ERRCODE='22023'; END IF;
 v_start:=public.fn_union_week_start(v_end-interval '1 day');
 -- Invoices this workspace issued: union square-ups for a union, agent bills for a club.
 SELECT coalesce(jsonb_agg(d.doc ORDER BY d.club_name,d.doc->>'name'),'[]'::jsonb) INTO v_docs FROM (
  SELECT c.name AS club_name,jsonb_build_object('kind','invoice','invoice_id',i.id,'number',i.invoice_number,'club_id',i.club_id,'club_name',c.name,
    'name',CASE WHEN i.source_credit_invoice_id IS NULL THEN c.name ELSE coalesce(nullif(btrim(ap.display_name),''),ap.username,'Agent') END,
    'direction',i.breakdown->>'direction','owed',r.r->'owed','paid',r.r->'paid','remaining',r.r->'remaining','status',r.r->'status','nothing_owed',r.r->'nothing_owed',
    'rake',(i.breakdown->>'rake_generated')::numeric,'win_loss',(i.breakdown->>'players_won')::numeric,'rakeback',(i.breakdown->>'rakeback_due')::numeric,
    'can_resend',public.fn_accounting_issuer_authority(p_user,i.id) AND NOT smarter_private.test_identity_in_real_club(p_user,i.club_id),
    'recipients',coalesce((SELECT jsonb_agg(jsonb_build_object('name',coalesce(nullif(btrim(pr.display_name),''),pr.username,'Member'),'sent_at',d.delivered_at,
       'opened_at',(SELECT mr.read_at FROM public.social_message_reads mr WHERE mr.message_id=d.message_id AND mr.user_id=d.recipient_id),
       'resent_at',(SELECT max(w.sent_at) FROM public.weekly_document_resends w WHERE w.document_key=i.id::text AND w.recipient_id=d.recipient_id)) ORDER BY d.delivered_at,pr.username)
      FROM public.accounting_invoice_deliveries d LEFT JOIN public.profiles pr ON pr.id=d.recipient_id WHERE d.invoice_id=i.id),'[]'::jsonb)) AS doc
  FROM public.settlement_invoices i JOIN public.clubs c ON c.id=i.club_id
  LEFT JOIN public.credit_invoices ci ON ci.id=i.source_credit_invoice_id LEFT JOIN public.agents a ON a.id=ci.agent_id LEFT JOIN public.profiles ap ON ap.id=a.user_id
  CROSS JOIN LATERAL (SELECT public.fn_messenger_invoice_row(p_user,i.id) AS r) r
  WHERE i.club_id=ANY(v_clubs) AND i.status IS DISTINCT FROM 'cancelled' AND (
   (v_union AND i.invoice_type='union_weekly_squareup' AND i.breakdown->>'union_id'=p_scope::text AND (i.breakdown->>'period_end')::timestamptz=v_end)
   OR (NOT v_union AND ci.period_end=v_end AND ci.status IS DISTINCT FROM 'void'))) d;
 -- Agent statements. The club owner reads the club's own statement, so has none here.
 SELECT coalesce(jsonb_agg(jsonb_build_object('kind','statement','club_id',s.club_id,'club_name',c.name,'agent_user_id',s.agent_user_id,
   'name',coalesce(nullif(btrim(pr.display_name),''),pr.username,'Agent'),'role',s.own->>'role','people',s.people,
   'rake',s.rake,'win_loss',s.net,'rakeback_earned',(s.own->>'agent_commission')::numeric,'paid_to_players',(s.own->>'sent_to_players')::numeric,
   'passed_to_agents',(s.own->>'sent_to_agents')::numeric,'net_kept',(s.own->>'agent_net')::numeric,
   'sent_at',d.delivered_at,'quiet',d.delivered_at IS NOT NULL AND d.notification_id IS NULL,
   -- A quiet week is stored as read when it is written; that is not the agent opening it.
   'opened_at',(SELECT mr.read_at FROM public.social_message_reads mr WHERE mr.message_id=d.message_id AND mr.user_id=s.agent_user_id AND mr.read_at>d.delivered_at),
   'resent_at',(SELECT max(w.sent_at) FROM public.weekly_document_resends w WHERE w.document_key=s.club_id::text||':'||s.agent_user_id::text||':'||extract(epoch FROM v_end)::bigint::text),
   'can_resend',smarter_private.invoice_club_manager(p_user,s.club_id) AND NOT smarter_private.test_identity_in_real_club(p_user,s.club_id))
   ORDER BY c.name,s.rake DESC NULLS LAST,pr.username),'[]'::jsonb) INTO v_st
 FROM (SELECT st.club_id,st.agent_user_id,(st.statement->'totals'->>'fees')::numeric AS rake,(st.statement->'totals'->>'poker_net')::numeric AS net,
   jsonb_array_length(st.statement->'people') AS people,(SELECT p FROM jsonb_array_elements(st.statement->'people') p WHERE p->>'user_id'=st.agent_user_id::text LIMIT 1) AS own
   FROM smarter_private.weekly_agent_statements st WHERE st.period_end=v_end AND st.club_id=ANY(v_clubs)) s
 JOIN public.clubs c ON c.id=s.club_id LEFT JOIN public.profiles pr ON pr.id=s.agent_user_id
 LEFT JOIN public.agent_weekly_statement_deliveries d ON d.agent_user_id=s.agent_user_id AND d.club_id=s.club_id AND d.period_end=v_end
 WHERE c.owner_id IS DISTINCT FROM s.agent_user_id;
 SELECT coalesce(jsonb_agg(jsonb_build_object('club_id',c.id,'club_name',c.name,'kind',CASE WHEN v_union THEN 'union' ELSE 'credit' END,'on',coalesce(w.reminders_on,true)) ORDER BY c.name),'[]'::jsonb)
 INTO v_sw FROM public.clubs c LEFT JOIN public.invoice_reminder_club_switches w ON w.club_id=c.id AND w.invoice_kind=CASE WHEN v_union THEN 'union' ELSE 'credit' END WHERE c.id=ANY(v_clubs);
 RETURN jsonb_build_object('success',true,'is_union',v_union,'scope_id',p_scope,
  'scope_name',(SELECT coalesce((SELECT u.name FROM public.unions u WHERE v_union AND u.id=p_scope),(SELECT c.name FROM public.clubs c WHERE c.id=p_scope))),
  'week',jsonb_build_object('period_start',v_start,'period_end',v_end),'invoices',v_docs,'statements',v_st,'reminders',v_sw);
END $function$;

CREATE FUNCTION public.fn_resend_weekly_document(p_user uuid,p_kind text,p_invoice uuid,p_club uuid,p_agent uuid,p_period_end timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $function$
-- Send Again, by the issuer only. A document that never went out is delivered; one that did gets a
-- new notice opening the same message, so a person never holds two copies. At most once an hour each.
DECLARE inv public.settlement_invoices%ROWTYPE; v_end timestamptz; v_start timestamptz; v_key text; v_club uuid; v_sent int:=0; v_wait int:=0; v_new boolean:=false; rec record; r jsonb; v_club_name text;
BEGIN
 IF NOT public.fn_caller_is_engine() OR p_user IS NULL THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 IF p_kind='invoice' THEN
  SELECT * INTO inv FROM public.settlement_invoices i WHERE i.id=p_invoice AND i.status IS DISTINCT FROM 'cancelled'
   AND (i.invoice_type='union_weekly_squareup' OR i.source_credit_invoice_id IS NOT NULL);
  IF inv.id IS NULL THEN RAISE EXCEPTION 'Invoice Not Found' USING ERRCODE='22023'; END IF;
  IF NOT public.fn_accounting_issuer_authority(p_user,inv.id) THEN RAISE EXCEPTION 'Only The Account That Issued This Can Send It Again' USING ERRCODE='42501'; END IF;
  v_key:=inv.id::text; v_club:=inv.club_id;
 ELSIF p_kind='statement' THEN
  IF p_club IS NULL OR p_agent IS NULL OR p_period_end IS NULL THEN RAISE EXCEPTION 'Agent, club and week required' USING ERRCODE='22023'; END IF;
  v_end:=public.fn_union_week_start(p_period_end); v_start:=public.fn_union_week_start(v_end-interval '1 day');
  IF NOT smarter_private.invoice_club_manager(p_user,p_club) THEN RAISE EXCEPTION 'Only The Account That Issued This Can Send It Again' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS(SELECT FROM smarter_private.weekly_agent_statements s WHERE s.period_end=v_end AND s.club_id=p_club AND s.agent_user_id=p_agent)
  THEN RAISE EXCEPTION 'Statement Not Found' USING ERRCODE='22023'; END IF;
  v_key:=p_club::text||':'||p_agent::text||':'||extract(epoch FROM v_end)::bigint::text; v_club:=p_club;
 ELSE RAISE EXCEPTION 'Unknown document' USING ERRCODE='22023'; END IF;
 IF smarter_private.test_identity_in_real_club(p_user,v_club) THEN RAISE EXCEPTION 'Test Accounts Cannot Send Documents In A Real Club' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('weekly-document-resend:'||v_key,0));
 SELECT c.name INTO v_club_name FROM public.clubs c WHERE c.id=v_club;
 IF p_kind='statement' AND NOT EXISTS(SELECT FROM public.agent_weekly_statement_deliveries d WHERE d.agent_user_id=p_agent AND d.club_id=p_club AND d.period_end=v_end) THEN
  r:=smarter_private.send_agent_weekly_statement(p_agent,p_club,v_start,v_end);
  IF r->>'outcome'='not_due' THEN RAISE EXCEPTION 'The Club Owner Reads The Club Statement Instead' USING ERRCODE='22023'; END IF;
  INSERT INTO public.weekly_document_resends(document_kind,club_id,document_key,recipient_id,sent_by,outcome) VALUES(p_kind,v_club,v_key,p_agent,p_user,'delivered');
  RETURN jsonb_build_object('success',true,'outcome','delivered','people',1);
 END IF;
 IF p_kind='invoice' AND NOT EXISTS(SELECT FROM public.accounting_invoice_deliveries d WHERE d.invoice_id=inv.id) THEN
  PERFORM public.fn_deliver_accounting_invoice(inv.id); v_new:=true;
 END IF;
 FOR rec IN
  SELECT d.recipient_id AS person,d.message_id,m.conversation_id,'accounting_invoice' AS kind,'Invoice '||coalesce(inv.invoice_number,'') AS title FROM public.accounting_invoice_deliveries d
   JOIN public.social_messages m ON m.id=d.message_id WHERE p_kind='invoice' AND d.invoice_id=inv.id AND d.recipient_id<>p_user
  UNION ALL SELECT d.agent_user_id,d.message_id,d.conversation_id,'agent_weekly_statement','Weekly Statement · '||coalesce(v_club_name,'Club') FROM public.agent_weekly_statement_deliveries d
   WHERE p_kind='statement' AND d.agent_user_id=p_agent AND d.club_id=p_club AND d.period_end=v_end
 LOOP
  IF v_new THEN
   INSERT INTO public.weekly_document_resends(document_kind,club_id,document_key,recipient_id,sent_by,outcome) VALUES(p_kind,v_club,v_key,rec.person,p_user,'delivered');
   v_sent:=v_sent+1; CONTINUE;
  END IF;
  IF EXISTS(SELECT FROM public.weekly_document_resends w WHERE w.document_key=v_key AND w.recipient_id=rec.person AND w.sent_at>now()-interval '1 hour') THEN v_wait:=v_wait+1; CONTINUE; END IF;
  INSERT INTO public.notifications(user_id,type,title,message,data,read,action_url,metadata)
  VALUES(rec.person,rec.kind,rec.title,'Sent To You Again. Tap To Open It.',
   jsonb_build_object('conversation_id',rec.conversation_id,'conversationId',rec.conversation_id,'message_id',rec.message_id,'invoice_id',inv.id,'club_id',v_club,'resent',true),
   false,'/hub/messenger?conversation='||rec.conversation_id::text,jsonb_build_object('resent',true,'message_id',rec.message_id));
  INSERT INTO public.weekly_document_resends(document_kind,club_id,document_key,recipient_id,sent_by,outcome) VALUES(p_kind,v_club,v_key,rec.person,p_user,'notified_again');
  v_sent:=v_sent+1;
 END LOOP;
 IF v_sent=0 AND v_wait>0 THEN RAISE EXCEPTION 'Already Sent In The Last Hour' USING ERRCODE='PT409'; END IF;
 IF v_sent=0 THEN RAISE EXCEPTION 'There Is Nobody Else To Send This To' USING ERRCODE='22023'; END IF;
 RETURN jsonb_build_object('success',true,'outcome',CASE WHEN v_new THEN 'delivered' ELSE 'notified_again' END,'people',v_sent);
END $function$;

CREATE FUNCTION smarter_private.running_week_agents(p_club uuid,p_from timestamptz)
RETURNS TABLE(agent_user_id uuid,role text,people bigint,rake numeric,win_loss numeric) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $function$
 -- Everyone's play since p_from, added to each agent above them in today's tree.
 WITH RECURSIVE facts AS MATERIALIZED (
  SELECT f.user_id,sum(f.fee) AS fee,sum(f.winnings) AS net FROM public.ca_club_acct_fact_ct f
  WHERE f.club_id=p_club AND f.stat_date>=public.fn_ca_accounting_day(p_from) GROUP BY f.user_id
 ), ag AS MATERIALIZED (
  SELECT a.user_id,a.role,up.user_id AS parent FROM public.agents a LEFT JOIN public.agents up ON up.id=a.parent_agent_id WHERE a.club_id=p_club AND a.status='active'
 ), chain(person,at,path) AS (
  SELECT f.user_id,f.user_id,ARRAY[f.user_id] FROM facts f
  UNION ALL SELECT c.person,n.next,c.path||n.next FROM chain c
   CROSS JOIN LATERAL (SELECT coalesce((SELECT ag.parent FROM ag WHERE ag.user_id=c.at),
     (SELECT m.agent_id FROM public.club_members m WHERE m.club_id=p_club AND m.user_id=c.at LIMIT 1)) AS next) n
   WHERE n.next IS NOT NULL AND NOT n.next=ANY(c.path) AND cardinality(c.path)<12
 )
 SELECT ag.user_id,ag.role,count(f.user_id),round(coalesce(sum(f.fee),0),2),round(coalesce(sum(f.net),0),2)
 FROM ag LEFT JOIN chain c ON c.at=ag.user_id LEFT JOIN facts f ON f.user_id=c.person GROUP BY ag.user_id,ag.role
$function$;

CREATE FUNCTION public.fn_invoice_running_week(p_user uuid,p_scope uuid,p_agent uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $function$
-- This week so far, before anything is billed. For a union or club it is also the Monday preview:
-- each club's likely invoice and anything that looks unusual. Never final, and nothing waits for it.
DECLARE v_start timestamptz:=public.fn_union_week_start(now()); v_end timestamptz:=public.fn_union_week_start(public.fn_union_week_start(now())+interval '8 days');
 v_scope jsonb; v_clubs uuid[]; v_union boolean; v_part numeric; v_out jsonb; v_agents jsonb; v_flags jsonb; v_late boolean;
BEGIN
 v_part:=round((extract(epoch FROM now()-v_start)/extract(epoch FROM v_end-v_start))::numeric,4);
 IF p_agent IS NOT NULL THEN
  IF NOT public.fn_caller_is_engine() OR p_user IS NULL THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
  IF p_scope IS NULL OR NOT public.fn_agent_statement_viewer_allowed(p_user,p_agent,p_scope,v_start) THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
  SELECT jsonb_build_object('people',x.people,'rake',x.rake,'win_loss',x.win_loss) INTO v_out FROM smarter_private.running_week_agents(p_scope,v_start) x WHERE x.agent_user_id=p_agent;
  RETURN jsonb_build_object('success',true,'final',false,'as_of',now(),'week',jsonb_build_object('period_start',v_start,'period_end',v_end),'agent',v_out);
 END IF;
 v_scope:=smarter_private.invoice_scope(p_user,p_scope); v_union:=(v_scope->>'is_union')::boolean;
 v_clubs:=ARRAY(SELECT x::uuid FROM jsonb_array_elements_text(v_scope->'clubs') x);
 -- Early in the week a comparison with whole weeks means nothing, so flags start on Sunday.
 v_late:=v_part>=0.85;
 WITH live AS (
  SELECT c.id,c.name,coalesce(f.fee,0) AS rake,coalesce(f.net,0) AS net,coalesce(f.people,0) AS people FROM public.clubs c
  LEFT JOIN LATERAL (SELECT sum(x.fee) AS fee,sum(x.winnings) AS net,count(DISTINCT x.user_id) AS people FROM public.ca_club_acct_fact_ct x
   WHERE x.club_id=c.id AND x.stat_date>=public.fn_ca_accounting_day(v_start)) f ON true WHERE c.id=ANY(v_clubs)
 ), past AS (
  SELECT i.club_id,(i.breakdown->>'rake_generated')::numeric AS rake,(i.breakdown->>'rakeback_due')::numeric AS back,(i.breakdown->>'period_end')::timestamptz AS pe
  FROM public.settlement_invoices i WHERE i.club_id=ANY(v_clubs) AND i.invoice_type='union_weekly_squareup' AND i.status IS DISTINCT FROM 'cancelled'
   AND (i.breakdown->>'period_end')::timestamptz>v_start-interval '28 days'
 ), base AS (
  SELECT l.*,(SELECT avg(p.rake) FROM past p WHERE p.club_id=l.id) AS usual,
   (SELECT p.back/nullif(p.rake,0) FROM past p WHERE p.club_id=l.id AND p.rake>0 ORDER BY p.pe DESC LIMIT 1) AS share FROM live l
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('club_id',b.id,'club_name',b.name,'people',b.people,'rake',round(b.rake,2),'win_loss',round(b.net,2),
   'usual_rake',round(b.usual,2),'rakeback',round(b.rake*b.share,2),
   'estimate',CASE WHEN b.share IS NOT NULL THEN round(b.net+b.rake*b.share,2) END,
   'direction',CASE WHEN b.share IS NULL THEN NULL WHEN round(b.net+b.rake*b.share,2)>0 THEN 'union_owes' WHEN round(b.net+b.rake*b.share,2)<0 THEN 'owes_union' ELSE 'settled' END) ORDER BY b.name),'[]'::jsonb),
  coalesce(jsonb_agg(jsonb_build_object('kind',CASE WHEN b.rake>b.usual THEN 'club_high' ELSE 'club_low' END,'club_name',b.name,'rake',round(b.rake,2),'usual',round(b.usual,2)) ORDER BY b.name)
   FILTER(WHERE v_late AND b.usual>=500 AND (b.rake>b.usual*2.5 OR b.rake<b.usual*0.3)),'[]'::jsonb)
 INTO v_out,v_flags FROM base b;
 WITH a AS (
  SELECT c.id AS club_id,c.name AS club_name,c.owner_id,x.* FROM unnest(v_clubs) k(id) JOIN public.clubs c ON c.id=k.id CROSS JOIN LATERAL smarter_private.running_week_agents(c.id,v_start) x
 ), named AS (
  SELECT a.*,coalesce(nullif(btrim(pr.display_name),''),pr.username,'Agent') AS name,
   (SELECT avg((s.statement->'totals'->>'fees')::numeric) FROM smarter_private.weekly_agent_statements s WHERE s.club_id=a.club_id AND s.agent_user_id=a.agent_user_id AND s.period_end>v_start-interval '28 days') AS usual
  FROM a LEFT JOIN public.profiles pr ON pr.id=a.agent_user_id WHERE a.agent_user_id IS DISTINCT FROM a.owner_id
 ), gone AS (
  SELECT c.name AS club_name,coalesce(nullif(btrim(pr.display_name),''),pr.username,'Agent') AS name FROM smarter_private.weekly_agent_statements s JOIN public.clubs c ON c.id=s.club_id LEFT JOIN public.profiles pr ON pr.id=s.agent_user_id
  WHERE s.period_end=v_start AND s.club_id=ANY(v_clubs) AND s.agent_user_id IS DISTINCT FROM c.owner_id AND NOT EXISTS(SELECT FROM a WHERE a.club_id=s.club_id AND a.agent_user_id=s.agent_user_id)
 )
 SELECT jsonb_build_object('count',(SELECT count(*) FROM named),'with_play',(SELECT count(*) FROM named WHERE people>0),
   'list',CASE WHEN v_union THEN '[]'::jsonb ELSE coalesce((SELECT jsonb_agg(jsonb_build_object('agent_user_id',n.agent_user_id,'name',n.name,'role',n.role,'people',n.people,'rake',n.rake,'win_loss',n.win_loss) ORDER BY n.rake DESC,n.name) FROM named n),'[]'::jsonb) END),
  v_flags||coalesce((SELECT jsonb_agg(jsonb_build_object('kind',CASE WHEN n.rake>n.usual THEN 'agent_high' ELSE 'agent_low' END,'club_name',n.club_name,'name',n.name,'rake',n.rake,'usual',round(n.usual,2)) ORDER BY abs(n.rake-n.usual) DESC)
    FROM named n WHERE v_late AND n.usual>=100 AND (n.rake>n.usual*3 OR n.rake<n.usual*0.2)),'[]'::jsonb)
  ||coalesce((SELECT jsonb_agg(jsonb_build_object('kind','agent_gone','club_name',g.club_name,'name',g.name) ORDER BY g.name) FROM gone g),'[]'::jsonb)
 INTO v_agents,v_flags;
 RETURN jsonb_build_object('success',true,'final',false,'as_of',now(),'is_union',v_union,'flags_ready',v_late,'part',v_part,
  'week',jsonb_build_object('period_start',v_start,'period_end',v_end),'clubs',v_out,'agents',v_agents,'flags',v_flags);
END $function$;

CREATE FUNCTION public.fn_invoice_history(p_user uuid,p_scope uuid,p_agent uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $function$
-- The last twelve closed weeks, from the issued invoices or the agent's stored statements.
DECLARE v_scope jsonb; v_clubs uuid[]; v_from timestamptz:=public.fn_union_week_start(now())-interval '80 days'; v_rows jsonb;
BEGIN
 IF p_agent IS NOT NULL THEN
  IF NOT public.fn_caller_is_engine() OR p_user IS NULL OR p_scope IS NULL OR NOT public.fn_agent_statement_viewer_allowed(p_user,p_agent,p_scope,public.fn_union_week_start(now()))
  THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('period_end',s.period_end,'rake',(s.statement->'totals'->>'fees')::numeric,'win_loss',(s.statement->'totals'->>'poker_net')::numeric,
    'rakeback',(o.p->>'agent_commission')::numeric,'net',(o.p->>'agent_net')::numeric) ORDER BY s.period_end),'[]'::jsonb) INTO v_rows
  FROM smarter_private.weekly_agent_statements s LEFT JOIN LATERAL (SELECT p FROM jsonb_array_elements(s.statement->'people') p WHERE p->>'user_id'=p_agent::text LIMIT 1) o ON true
  WHERE s.club_id=p_scope AND s.agent_user_id=p_agent AND s.period_end>v_from;
  RETURN jsonb_build_object('success',true,'kind','agent','weeks',v_rows);
 END IF;
 v_scope:=smarter_private.invoice_scope(p_user,p_scope); v_clubs:=ARRAY(SELECT x::uuid FROM jsonb_array_elements_text(v_scope->'clubs') x);
 -- Net is signed the way each side reads it: what the union collects, or what the club gets.
 WITH i AS (
  SELECT (i.breakdown->>'period_end')::timestamptz AS pe,c.id,c.name,(i.breakdown->>'rake_generated')::numeric AS rake,(i.breakdown->>'players_won')::numeric AS net,
   (i.breakdown->>'rakeback_due')::numeric AS back,abs(i.net_amount)*CASE WHEN (i.breakdown->>'direction'='club owes union')=(v_scope->>'is_union')::boolean THEN 1 ELSE -1 END AS bill
  FROM public.settlement_invoices i JOIN public.clubs c ON c.id=i.club_id WHERE i.club_id=ANY(v_clubs) AND i.invoice_type='union_weekly_squareup' AND i.status IS DISTINCT FROM 'cancelled'
   AND (NOT (v_scope->>'is_union')::boolean OR i.breakdown->>'union_id'=p_scope::text) AND (i.breakdown->>'period_end')::timestamptz>v_from
 )
 SELECT coalesce(jsonb_agg(w.j ORDER BY w.pe),'[]'::jsonb) INTO v_rows FROM (SELECT i.pe,jsonb_build_object('period_end',i.pe,'rake',sum(i.rake),'win_loss',sum(i.net),'rakeback',sum(i.back),'net',sum(i.bill),
   'clubs',jsonb_agg(jsonb_build_object('club_id',i.id,'club_name',i.name,'rake',i.rake,'net',i.bill) ORDER BY i.name)) AS j FROM i GROUP BY i.pe) w;
 RETURN jsonb_build_object('success',true,'kind',CASE WHEN (v_scope->>'is_union')::boolean THEN 'union' ELSE 'club' END,'weeks',v_rows);
END $function$;

CREATE FUNCTION public.fn_set_invoice_reminders(p_user uuid,p_scope uuid,p_club uuid,p_on boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $function$
-- The issuer decides: a union for its invoices to one club, a club for its agents' bills.
DECLARE v_scope jsonb:=smarter_private.invoice_scope(p_user,p_scope); v_kind text:=CASE WHEN (v_scope->>'is_union')::boolean THEN 'union' ELSE 'credit' END;
BEGIN
 IF p_on IS NULL OR p_club IS NULL OR NOT v_scope->'clubs' ? p_club::text THEN RAISE EXCEPTION 'Club Not Found' USING ERRCODE='22023'; END IF;
 IF smarter_private.test_identity_in_real_club(p_user,p_club) THEN RAISE EXCEPTION 'Test Accounts Cannot Change A Real Club' USING ERRCODE='42501'; END IF;
 INSERT INTO public.invoice_reminder_club_switches(club_id,invoice_kind,reminders_on,changed_by) VALUES(p_club,v_kind,p_on,p_user)
 ON CONFLICT(club_id,invoice_kind) DO UPDATE SET reminders_on=EXCLUDED.reminders_on,changed_by=EXCLUDED.changed_by,changed_at=now();
 RETURN jsonb_build_object('success',true,'club_id',p_club,'kind',v_kind,'on',p_on);
END $function$;

REVOKE ALL ON FUNCTION smarter_private.send_agent_weekly_statement(uuid,uuid,timestamptz,timestamptz),smarter_private.invoice_club_manager(uuid,uuid),smarter_private.invoice_scope(uuid,uuid),
 smarter_private.running_week_agents(uuid,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.fn_invoice_week_book(uuid,uuid,timestamptz),public.fn_resend_weekly_document(uuid,text,uuid,uuid,uuid,timestamptz),public.fn_invoice_running_week(uuid,uuid,uuid),
 public.fn_invoice_history(uuid,uuid,uuid),public.fn_set_invoice_reminders(uuid,uuid,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fn_invoice_week_book(uuid,uuid,timestamptz),public.fn_resend_weekly_document(uuid,text,uuid,uuid,uuid,timestamptz),public.fn_invoice_running_week(uuid,uuid,uuid),
 public.fn_invoice_history(uuid,uuid,uuid),public.fn_set_invoice_reminders(uuid,uuid,uuid,boolean) TO service_role;

COMMIT;
