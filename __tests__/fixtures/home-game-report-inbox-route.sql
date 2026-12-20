-- Production bodies of the Report A Bug delivery (Club Arena 20261109224532), plus the
-- columns of the Messenger, push and ticket tables they write. Bodies are pinned by md5 in
-- home-game-report-inbox-postgres.test.mjs.

CREATE TABLE public.live_help_tickets(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, conversation_id uuid, subject text NOT NULL, description text NOT NULL,
  priority text NOT NULL DEFAULT 'medium' CHECK (priority = ANY (ARRAY['low','medium','high','critical'])), status text NOT NULL DEFAULT 'open' CHECK (status = ANY (ARRAY['open','in_progress','resolved','closed'])),
  created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.user_feedback(id uuid PRIMARY KEY, user_id uuid, category text, description text, created_at timestamptz);
CREATE TABLE public.bug_report_routing(id boolean PRIMARY KEY DEFAULT true, recipient_user_id uuid, sender_user_id uuid, conversation_id uuid, updated_at timestamptz);
CREATE TABLE public.bug_report_deliveries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), source_table text, source_id uuid, status text, reference text, recipient_user_id uuid, sender_user_id uuid,
  conversation_id uuid, message_id uuid, push_outbox_id uuid, attempts int NOT NULL DEFAULT 0, last_error text, delivered_at timestamptz, UNIQUE(source_table, source_id));
CREATE TABLE public.social_conversations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), is_group boolean);
CREATE TABLE public.social_conversation_participants(conversation_id uuid, user_id uuid);
CREATE TABLE public.social_messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), conversation_id uuid, sender_id uuid, content text, message_type text, media_metadata jsonb, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS public.push_outbox(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), recipient_user_id uuid, title text, body text, url text, event text, tag text, status text, failure_reason text, related_entity_id uuid);

CREATE OR REPLACE FUNCTION public.fn_route_bug_report_to_owner(p_source_table text, p_source_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $fn$
DECLARE
  cfg           public.bug_report_routing%ROWTYPE;
  d             public.bug_report_deliveries%ROWTYPE;
  v_user        uuid;
  v_subject     text;
  v_description text;
  v_priority    text;
  v_page        text;
  v_created     timestamptz;
  v_category    text;
  v_kind        text;
  v_reference   text;
  v_username    text;
  v_full_name   text;
  v_reporter    text;
  v_content     text;
  v_conv        uuid;
  v_msg         uuid;
  v_outbox      uuid;
  v_outbox_status text;
  v_outbox_reason text;
BEGIN
  IF p_source_id IS NULL OR p_source_table IS NULL
     OR p_source_table NOT IN ('live_help_tickets', 'user_feedback') THEN
    RAISE EXCEPTION 'bug_report_route_unknown_source' USING ERRCODE = '22023';
  END IF;

  -- The configured row is also the serialization point: two reports never
  -- create two conversations, and a repeat call waits for the first.
  SELECT * INTO cfg FROM public.bug_report_routing WHERE id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'bug_report_routing_not_configured' USING ERRCODE = '55000';
  END IF;

  INSERT INTO public.bug_report_deliveries (source_table, source_id, status)
  VALUES (p_source_table, p_source_id, 'pending')
  ON CONFLICT (source_table, source_id) DO NOTHING;

  SELECT * INTO d FROM public.bug_report_deliveries
   WHERE source_table = p_source_table AND source_id = p_source_id
   FOR UPDATE;

  IF d.status = 'delivered' THEN
    RETURN jsonb_build_object(
      'status', 'delivered', 'already_delivered', true, 'delivery_id', d.id,
      'reference', d.reference, 'conversation_id', d.conversation_id,
      'message_id', d.message_id, 'push_outbox_id', d.push_outbox_id);
  END IF;

  IF p_source_table = 'live_help_tickets' THEN
    SELECT t.user_id, t.subject, t.description, t.priority, t.created_at
      INTO v_user, v_subject, v_description, v_priority, v_created
      FROM public.live_help_tickets t WHERE t.id = p_source_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'bug_report_source_missing' USING ERRCODE = 'P0002';
    END IF;
    IF COALESCE(v_subject, '') LIKE '[BUG]%' THEN
      v_kind := 'Bug Report';
      v_reference := 'BUG-' || upper(left(p_source_id::text, 8));
    ELSE
      v_kind := 'Help Ticket';
      v_reference := 'HELP-' || upper(left(p_source_id::text, 8));
    END IF;
    v_subject := btrim(regexp_replace(COALESCE(v_subject, ''), '^\[BUG\]\s*', ''));
    -- fn_submit_bug_report_to_admin appends "---, Page, User Agent, Reported"
    -- to the description. Lift the page out and keep the reporter's words.
    v_page := NULLIF(btrim(substring(COALESCE(v_description, '') from E'\n---\nPage: ([^\n]*)')), '');
    v_description := btrim(split_part(COALESCE(v_description, ''), E'\n\n---\nPage: ', 1));
  ELSE
    SELECT f.user_id, f.category, f.description, f.created_at
      INTO v_user, v_category, v_description, v_created
      FROM public.user_feedback f WHERE f.id = p_source_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'bug_report_source_missing' USING ERRCODE = 'P0002';
    END IF;
    v_kind := CASE lower(COALESCE(v_category, ''))
                WHEN 'bug' THEN 'Bug Report'
                WHEN 'suggestion' THEN 'Suggestion'
                ELSE 'Support Request' END;
    v_reference := 'CA-' || upper(left(p_source_id::text, 8));
    v_subject := 'Club Arena ' || v_kind;
    v_page := 'Club Arena Help';
    v_priority := NULL;
    v_description := btrim(COALESCE(v_description, ''));
  END IF;

  IF v_subject = '' THEN v_subject := 'No Subject'; END IF;
  IF v_description = '' THEN v_description := 'No Description Provided'; END IF;

  IF v_user IS NULL THEN
    v_reporter := 'Anonymous User';
  ELSE
    SELECT NULLIF(btrim(p.username), ''), NULLIF(btrim(p.full_name), '')
      INTO v_username, v_full_name
      FROM public.profiles p WHERE p.id = v_user;
    v_reporter := COALESCE(v_full_name, v_username, 'Unknown User')
      || CASE WHEN v_username IS NOT NULL THEN ' (@' || v_username || ')' ELSE '' END;
  END IF;

  v_content :=
       v_kind || CASE WHEN v_priority IS NOT NULL THEN ' [' || upper(v_priority) || ']' ELSE '' END || E'\n'
    || 'Subject: ' || v_subject || E'\n'
    || 'Reference: ' || v_reference || E'\n'
    || 'Reporter: ' || v_reporter || E'\n'
    || 'Priority: ' || COALESCE(initcap(v_priority), 'Not Provided') || E'\n'
    || 'Page: ' || COALESCE(v_page, 'Not Provided') || E'\n'
    || 'Reported: ' || to_char(COALESCE(v_created, clock_timestamp()) AT TIME ZONE 'America/Chicago', 'YYYY-MM-DD HH24:MI') || ' Central' || E'\n\n'
    || left(v_description, 6000) || E'\n\n'
    || CASE WHEN p_source_table = 'live_help_tickets'
            THEN 'Open Ticket Queue: https://smarter.poker/horses?tab=players' || E'\n'
            ELSE '' END
    || 'Record: ' || p_source_table || ' ' || p_source_id::text
    || CASE WHEN v_username IS NOT NULL
            THEN E'\n' || 'Reporter Profile: https://smarter.poker/hub/user/' || v_username
            ELSE '' END;

  -- The dedicated owner conversation. Reused while both parties are in it.
  v_conv := cfg.conversation_id;
  IF v_conv IS NOT NULL AND (
       SELECT count(*) FROM public.social_conversation_participants p
        WHERE p.conversation_id = v_conv
          AND p.user_id IN (cfg.recipient_user_id, cfg.sender_user_id)) <> 2 THEN
    v_conv := NULL;
  END IF;
  IF v_conv IS NULL THEN
    INSERT INTO public.social_conversations (is_group) VALUES (false) RETURNING id INTO v_conv;
    INSERT INTO public.social_conversation_participants (conversation_id, user_id)
    VALUES (v_conv, cfg.sender_user_id), (v_conv, cfg.recipient_user_id);
    UPDATE public.bug_report_routing
       SET conversation_id = v_conv, updated_at = clock_timestamp()
     WHERE id;
  END IF;

  INSERT INTO public.social_messages (conversation_id, sender_id, content, message_type, media_metadata)
  VALUES (v_conv, cfg.sender_user_id, v_content, 'text',
          jsonb_build_object('kind', 'bug_report', 'source_table', p_source_table,
                             'source_id', p_source_id, 'reference', v_reference,
                             'priority', v_priority, 'reporter_user_id', v_user))
  RETURNING id INTO v_msg;

  -- Its own first-class event in the existing durable outbox. The existing
  -- dispatcher claims, gates, sends and retries it like any other row.
  INSERT INTO public.push_outbox (recipient_user_id, title, body, url, event, tag, status, related_entity_id)
  VALUES (cfg.recipient_user_id,
          left(v_kind || ': ' || v_subject, 120),
          left(v_reporter
               || CASE WHEN v_priority IS NOT NULL THEN ' [' || upper(v_priority) || ']' ELSE '' END
               || ': ' || regexp_replace(v_description, '\s+', ' ', 'g'), 500),
          '/hub/messenger?conversation=' || v_conv::text,
          'bug_report',
          'bug_report:' || p_source_id::text,
          'pending',
          p_source_id)
  RETURNING id, status, failure_reason INTO v_outbox, v_outbox_status, v_outbox_reason;

  -- A guard that diverts this row is a defect in the route, not a delivery.
  IF v_outbox_status IS DISTINCT FROM 'pending' THEN
    RAISE EXCEPTION 'bug_report_push_refused_by_guard: % (%)', v_outbox_status, COALESCE(v_outbox_reason, 'no reason')
      USING ERRCODE = '23514';
  END IF;

  UPDATE public.bug_report_deliveries
     SET status = 'delivered', reference = v_reference,
         recipient_user_id = cfg.recipient_user_id, sender_user_id = cfg.sender_user_id,
         conversation_id = v_conv, message_id = v_msg, push_outbox_id = v_outbox,
         attempts = attempts + 1, last_error = NULL, delivered_at = clock_timestamp()
   WHERE id = d.id;

  RETURN jsonb_build_object(
    'status', 'delivered', 'already_delivered', false, 'delivery_id', d.id,
    'reference', v_reference, 'conversation_id', v_conv,
    'message_id', v_msg, 'push_outbox_id', v_outbox);
END
$fn$;

CREATE OR REPLACE FUNCTION public.fn_bug_report_route_on_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $fn$
DECLARE
  v_state text;
  v_error text;
BEGIN
  BEGIN
    PERFORM public.fn_route_bug_report_to_owner(TG_TABLE_NAME::text, NEW.id);
  EXCEPTION WHEN OTHERS THEN
    -- The report itself is never lost to a delivery fault. The block above
    -- rolled back whole (no half message, no orphan push); record the fault
    -- on the report's own receipt and tell Production Alerts.
    GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE, v_error = MESSAGE_TEXT;
    BEGIN
      INSERT INTO public.bug_report_deliveries AS r (source_table, source_id, status, attempts, last_error)
      VALUES (TG_TABLE_NAME::text, NEW.id, 'failed', 1, left(v_state || ': ' || v_error, 1000))
      ON CONFLICT (source_table, source_id) DO UPDATE
        SET status = 'failed', attempts = r.attempts + 1, last_error = EXCLUDED.last_error
        WHERE r.status <> 'delivered';
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'bug_report_delivery_receipt_failed for % %: %', TG_TABLE_NAME, NEW.id, SQLERRM;
    END;
    BEGIN
      PERFORM public.fn_record_operational_alert(
        'bug-report-routing',
        'bug-report-undelivered:' || TG_TABLE_NAME::text || ':' || NEW.id::text,
        'Bug Report Not Delivered To Owner Messenger', 'firing', 'warning',
        jsonb_build_object('target_task_id', '01a09b86-5ba8-7290-8657-1041f13dd3ca',
                           'source_table', TG_TABLE_NAME::text, 'source_id', NEW.id,
                           'sqlstate', v_state, 'error', left(v_error, 1000)));
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'bug_report_delivery_alert_failed for % %: %', TG_TABLE_NAME, NEW.id, SQLERRM;
    END;
    RAISE WARNING 'bug_report_route_failed for % %: % %', TG_TABLE_NAME, NEW.id, v_state, v_error;
  END;
  RETURN NEW;
END
$fn$;

CREATE TRIGGER zz_bug_report_reaches_owner AFTER INSERT ON public.live_help_tickets FOR EACH ROW EXECUTE FUNCTION public.fn_bug_report_route_on_insert();
