-- The reminder bodies and tables as installed in production on 2027-01-01, before 20270101021600 changes them.
CREATE TABLE public.invoice_reminder_settings(id boolean PRIMARY KEY DEFAULT true CHECK(id),enabled boolean NOT NULL DEFAULT true,system_sender_id uuid NOT NULL,updated_at timestamptz NOT NULL DEFAULT now());
INSERT INTO public.invoice_reminder_settings(system_sender_id) VALUES('2d1cd6c3-5700-4af9-a271-d4863fdab20d');
CREATE TABLE public.invoice_reminder_runs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),ran_at timestamptz NOT NULL DEFAULT clock_timestamp(),as_of timestamptz NOT NULL,outcome text NOT NULL,
 nudged_invoices integer NOT NULL DEFAULT 0,flagged_invoices integer NOT NULL DEFAULT 0,seeded_invoices integer NOT NULL DEFAULT 0,messages integer NOT NULL DEFAULT 0);
CREATE TABLE public.invoice_reminder_ledger(invoice_id uuid NOT NULL,stage text NOT NULL,delivery text NOT NULL,recipient_ids uuid[] NOT NULL DEFAULT '{}',remaining numeric NOT NULL,run_id uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT invoice_reminder_ledger_stage_check CHECK(stage IN('nudge','flag')),PRIMARY KEY(invoice_id,stage));
CREATE TABLE public.invoice_reminder_messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),run_id uuid NOT NULL,stage text NOT NULL,recipient_id uuid NOT NULL,conversation_id uuid,message_id uuid,notification_id uuid,invoice_ids uuid[] NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT invoice_reminder_messages_stage_check CHECK(stage IN('nudge','flag')),UNIQUE(run_id,stage,recipient_id));
CREATE TABLE public.invoice_reminder_conversations(user_id uuid PRIMARY KEY,conversation_id uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE FUNCTION public.fn_invoice_reminder_chips(p_amount numeric)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public','pg_temp' AS $$
 SELECT to_char(coalesce(p_amount,0),'FM999,999,999,999,990.00')||' Chips'
$$;
CREATE FUNCTION public.fn_invoice_reminder_time(p_at timestamptz)
RETURNS text LANGUAGE sql STABLE SET search_path TO 'public','pg_temp' AS $$
 SELECT to_char(p_at AT TIME ZONE 'America/Chicago','Dy Mon FMDD, FMHH12:MI AM')||' '
  ||CASE WHEN (p_at AT TIME ZONE 'America/Chicago')-(p_at AT TIME ZONE 'UTC')=interval '-5 hours' THEN 'CDT' ELSE 'CST' END
$$;
CREATE FUNCTION public.fn_invoice_reminder_week(p_start timestamptz,p_end timestamptz)
RETURNS text LANGUAGE sql STABLE SET search_path TO 'public','pg_temp' AS $$
 SELECT CASE WHEN p_end IS NULL THEN NULL
  WHEN p_start IS NULL OR p_start>=p_end THEN 'Week Ending '||to_char((p_end-interval '1 millisecond') AT TIME ZONE 'America/Los_Angeles','Dy Mon FMDD, YYYY')
  WHEN extract(year FROM p_start AT TIME ZONE 'America/Los_Angeles')=extract(year FROM (p_end-interval '1 millisecond') AT TIME ZONE 'America/Los_Angeles')
   THEN to_char(p_start AT TIME ZONE 'America/Los_Angeles','Dy Mon FMDD')||' To '||to_char((p_end-interval '1 millisecond') AT TIME ZONE 'America/Los_Angeles','Dy Mon FMDD, YYYY')
  ELSE to_char(p_start AT TIME ZONE 'America/Los_Angeles','Dy Mon FMDD, YYYY')||' To '||to_char((p_end-interval '1 millisecond') AT TIME ZONE 'America/Los_Angeles','Dy Mon FMDD, YYYY') END
$$;
CREATE FUNCTION public.fn_invoice_reminder_link(p_item jsonb)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public','pg_temp' AS $$
 SELECT CASE WHEN nullif(p_item->>'link_conversation_id','') IS NOT NULL THEN '/hub/messenger?conversation='||(p_item->>'link_conversation_id')
  WHEN nullif(p_item->>'link_club_id','') IS NOT NULL THEN '/hub/messenger?clubId='||(p_item->>'link_club_id')||'&folder=invoices'
  ELSE '/hub/messenger' END
$$;
CREATE FUNCTION public.fn_invoice_reminder_conversation(p_user uuid,p_sender uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE v_conv uuid;
BEGIN
 IF NOT public.fn_caller_is_engine() THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('invoice-reminder-conversation:'||p_user::text,0));
 SELECT rc.conversation_id INTO v_conv FROM public.invoice_reminder_conversations rc WHERE rc.user_id=p_user;
 IF v_conv IS NOT NULL AND (SELECT count(DISTINCT p.user_id) FROM public.social_conversation_participants p
   WHERE p.conversation_id=v_conv AND p.user_id IN(p_user,p_sender))=2
  AND NOT EXISTS(SELECT FROM public.social_conversation_participants p WHERE p.conversation_id=v_conv AND p.user_id<>ALL(ARRAY[p_user,p_sender]))
 THEN RETURN v_conv; END IF;
 INSERT INTO public.social_conversations(is_group,group_name) VALUES(true,'Invoice Reminders') RETURNING id INTO v_conv;
 INSERT INTO public.social_conversation_participants(conversation_id,user_id) VALUES(v_conv,p_sender),(v_conv,p_user);
 INSERT INTO public.invoice_reminder_conversations(user_id,conversation_id) VALUES(p_user,v_conv)
  ON CONFLICT(user_id) DO UPDATE SET conversation_id=EXCLUDED.conversation_id,created_at=now();
 RETURN v_conv;
END $$;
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
 RETURN CASE WHEN p_stage='nudge' THEN 'Invoice Payment Reminder'||E'\n'
   ||CASE WHEN n=1 THEN 'This Invoice Has Been Open For More Than 48 Hours.' ELSE 'These '||n||' Invoices Have Been Open For More Than 48 Hours.' END
  ELSE 'Unpaid Invoices Flagged'||E'\n'
   ||CASE WHEN n=1 THEN 'This Invoice Is Still Unpaid 5 Days After It Was Issued.' ELSE 'These '||n||' Invoices Are Still Unpaid 5 Days After They Were Issued.' END
  END
  ||E'\n\n'||v_lines
  ||CASE WHEN n>30 THEN E'\n\nPlus '||(n-30)||' More In Outstanding Invoices.' ELSE '' END
  ||E'\n\nTotal Remaining: '||public.fn_invoice_reminder_chips(v_total)
  ||E'\n'||CASE WHEN p_stage='nudge' THEN 'Tap An Invoice To Open It. The Receiver Confirms Payment With Mark As Paid.'
   ELSE 'Tap An Invoice To Open Outstanding Invoices, Where Mark As Paid Records A Payment.' END;
END $function$;
CREATE OR REPLACE FUNCTION public.fn_invoice_reminders_due(p_at timestamp with time zone)
 RETURNS TABLE(stage text, invoice_id uuid, recipient_id uuid, seed_only boolean, item jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE v_sender uuid; c record; r jsonb; v_payers uuid[]; v_flag uuid; v_union uuid; v_base jsonb; v_link_club uuid; v_person uuid;
 v_nudged boolean; v_flagged boolean; v_old boolean; v_conv uuid;
BEGIN
 IF NOT public.fn_caller_is_engine() THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 IF p_at IS NULL THEN RAISE EXCEPTION 'Time required' USING ERRCODE='22023'; END IF;
 SELECT s.system_sender_id INTO v_sender FROM public.invoice_reminder_settings s WHERE s.id;
 FOR c IN
  SELECT i.id,i.club_id,i.created_at,i.source_credit_invoice_id,
   nullif(i.breakdown->>'union_id','')::uuid AS union_id,i.breakdown->>'direction' AS direction,
   EXISTS(SELECT FROM public.invoice_reminder_ledger l WHERE l.invoice_id=i.id AND l.stage='nudge') AS nudged,
   EXISTS(SELECT FROM public.invoice_reminder_ledger l WHERE l.invoice_id=i.id AND l.stage='flag') AS flagged
  FROM public.settlement_invoices i
  WHERE i.created_at IS NOT NULL AND i.created_at<=p_at-interval '48 hours'
   AND i.status IS DISTINCT FROM 'cancelled'
   AND ((i.invoice_type='union_weekly_squareup' AND i.club_id IS DISTINCT FROM nullif(i.breakdown->>'union_id','')::uuid)
    OR i.source_credit_invoice_id IS NOT NULL)
  ORDER BY i.created_at,i.invoice_number,i.id
 LOOP
  v_nudged:=c.nudged; v_flagged:=c.flagged; v_old:=c.created_at<=p_at-interval '5 days';
  CONTINUE WHEN v_nudged AND (v_flagged OR NOT v_old);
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
  IF NOT v_nudged THEN
   IF v_old THEN
    stage:='nudge'; invoice_id:=c.id; recipient_id:=NULL; seed_only:=true; item:=v_base; RETURN NEXT;
   ELSIF coalesce(cardinality(v_payers),0)=0 THEN
    stage:='nudge'; invoice_id:=c.id; recipient_id:=NULL; seed_only:=false; item:=v_base; RETURN NEXT;
   ELSE
    FOREACH v_person IN ARRAY v_payers LOOP
     v_conv:=NULL;
     IF r->>'kind'='credit' THEN
      SELECT m.conversation_id INTO v_conv FROM public.accounting_invoice_deliveries d JOIN public.social_messages m ON m.id=d.message_id
       WHERE d.invoice_id=c.id AND d.recipient_id=v_person ORDER BY m.created_at DESC LIMIT 1;
      v_link_club:=c.club_id;
     ELSIF c.direction='union owes club' THEN v_link_club:=c.union_id;
     ELSE v_link_club:=c.club_id; END IF;
     stage:='nudge'; invoice_id:=c.id; recipient_id:=v_person; seed_only:=false;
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
    IF g.stage='nudge' THEN v_nudged:=v_nudged+1; ELSE v_flagged:=v_flagged+1; END IF;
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
  v_title:=CASE WHEN m.stage='nudge' THEN 'Invoice Payment Reminder' ELSE 'Unpaid Invoices Flagged' END;
  v_text:=CASE WHEN v_n=1 THEN 'Invoice '||coalesce(m.items->0->>'number','')||': '||coalesce(m.items->0->>'payer_name','Payer')||' Owes '
    ||coalesce(m.items->0->>'payee_name','Payee')||' '||public.fn_invoice_reminder_chips(v_total)
    ||CASE WHEN m.stage='nudge' THEN '. Open For More Than 48 Hours.' ELSE '. Still Unpaid After 5 Days.' END
   ELSE v_n||' Invoices '||CASE WHEN m.stage='nudge' THEN 'Open For More Than 48 Hours' ELSE 'Still Unpaid After 5 Days' END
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
