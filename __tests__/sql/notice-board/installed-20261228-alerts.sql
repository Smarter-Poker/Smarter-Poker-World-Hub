-- What production held on 2026-12-28 after 20261228193952, for the Notice Board
-- alerts: fn_notification_delivery_guard and fn_send_message_once are the
-- installed bodies (20261228210500 checks their md5). The rest are stand-ins.
ALTER TABLE public.notifications ADD COLUMN is_read boolean, ADD COLUMN link text;
ALTER TABLE public.social_messages ADD COLUMN message_type text, ADD COLUMN request_id uuid;
CREATE TABLE public.push_outbox(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), recipient_user_id uuid, title text, body text, url text, event text, tag text, icon_url text, status text, related_entity_id uuid);
CREATE TABLE public.messenger_send_requests(sender_id uuid, request_id uuid, message_id uuid, conversation_id uuid, notification_ids uuid[]);
CREATE TABLE public.club_join_deliveries(notification_id uuid, recipient_user_id uuid, member_user_id uuid, club_id uuid, admission_id uuid, state text);
CREATE FUNCTION public.fn_ca_is_fixture_account(p uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE FUNCTION public.fn_is_platform_operational_alert(a text, b text, c jsonb) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE FUNCTION public.fn_is_platform_alert_recipient(a uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE FUNCTION public.fn_caller_is_engine() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
CREATE FUNCTION public.fn_messenger_message_visible_to(m uuid, u uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
CREATE FUNCTION public.fn_send_message_once(p_conversation_id uuid, p_sender_id uuid, p_request_id uuid, p_content text, p_message_type text, p_metadata jsonb)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE m uuid := gen_random_uuid();
BEGIN
 INSERT INTO public.social_messages(id, conversation_id, sender_id, content, message_type, request_id) VALUES (m, p_conversation_id, p_sender_id, p_content, p_message_type, p_request_id);
 INSERT INTO public.messenger_send_requests VALUES (p_sender_id, p_request_id, m, p_conversation_id, NULL);
 RETURN jsonb_build_object('success', true, 'message_id', m, 'replayed', false);
END $$;

CREATE OR REPLACE FUNCTION public.fn_notification_delivery_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE actor_ uuid:=NEW.actor_id; candidate text;
BEGIN
 IF TG_OP='INSERT' THEN
  IF actor_ IS NULL THEN
    candidate:=coalesce(NEW.data->>'referee_id',NEW.data->>'actor_id',NEW.data->>'newUserId',
      NEW.data->>'sender_id',NEW.data->>'friend_id',NEW.data->>'liker_id',NEW.data->>'commenter_id');
    IF candidate ~* '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' THEN actor_:=candidate::uuid; END IF;
  END IF;
  IF actor_ IS NOT NULL AND actor_ IS DISTINCT FROM NEW.user_id
     AND public.fn_ca_is_fixture_account(actor_) AND NOT public.fn_ca_is_fixture_account(NEW.user_id)
  THEN RETURN NULL; END IF;
  IF NEW.type IN ('member_joined','club_invite_joined')
    AND NOT (NEW.type='club_invite_joined' AND COALESCE(NEW.data->>'source','')='club_host_auto_welcome'
             AND NEW.actor_id IS NULL)
    AND NOT EXISTS(
      SELECT FROM public.club_join_deliveries d
      WHERE d.notification_id=NEW.id AND d.recipient_user_id=NEW.user_id
        AND d.member_user_id=NEW.actor_id AND d.club_id::text=NEW.data->>'club_id'
        AND d.admission_id::text=NEW.data->>'admission_id' AND d.state='pending'
        AND NEW.data->>'join_delivery'='true' AND NEW.data->>'membership_status'='active'
    ) THEN RETURN NULL; END IF;
 END IF;
 IF public.fn_is_platform_operational_alert(NEW.type,NEW.title,NEW.data)
  AND NOT public.fn_is_platform_alert_recipient(NEW.user_id) THEN RETURN NULL; END IF;
 IF NEW.type='tournament_blinding_off' THEN
  -- Inline producers already own their push. Unmarked DB producers need the
  -- durable outbox here because returning NULL prevents the AFTER bridge.
  IF NEW.data->>'_push' IS NULL AND NEW.user_id IS NOT NULL
   AND NULLIF(btrim(NEW.title),'') IS NOT NULL
   AND COALESCE(NEW.created_at,now())>=now()-interval '30 minutes' THEN
   INSERT INTO public.push_outbox(recipient_user_id,title,body,url,event,tag,status,related_entity_id)
    VALUES(NEW.user_id,left(NEW.title,120),left(COALESCE(NEW.message,NEW.title),500),
     COALESCE(NULLIF(btrim(NEW.link),''),NULLIF(btrim(NEW.action_url),''),'/hub'),NEW.type,
     'tournament_blinding_off:'||COALESCE(NEW.data->>'tableId',NEW.data->>'table_id',NEW.id::text),
     'pending',NEW.id);
  END IF;
  RETURN NULL;
 END IF;
 RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.fn_send_message_once(
  p_conversation_id uuid, p_sender_id uuid, p_request_id uuid,
  p_content text, p_message_type text, p_metadata jsonb,
  p_notification_preview text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','extensions'
AS $function$
DECLARE
  v_result jsonb;
  v_receipt public.messenger_send_requests%ROWTYPE;
  v_message_id uuid;
  v_recipient uuid;
  v_notification_id uuid;
  v_ids uuid[] := ARRAY[]::uuid[];
  v_name text;
  v_avatar text;
  v_title text;
  v_url text;
  v_call_receipt boolean := COALESCE(
    left(p_content,length('[CALL_RECEIPT]'))='[CALL_RECEIPT]',false);
BEGIN
  IF NOT public.fn_caller_is_engine() THEN
    RAISE EXCEPTION 'Message Notification Send Is Server Only' USING ERRCODE='42501';
  END IF;
  IF NOT v_call_receipt AND (
       p_notification_preview IS NULL OR length(p_notification_preview)=0
       OR length(p_notification_preview)>500) THEN
    RAISE EXCEPTION 'Invalid Message Notification Preview' USING ERRCODE='22023';
  END IF;

  -- No second commit: the original function's sender participation lock and
  -- sender/request receipt lock remain held through this entire call.
  v_result := public.fn_send_message_once(
    p_conversation_id,p_sender_id,p_request_id,p_content,p_message_type,p_metadata);
  v_message_id := (v_result->>'message_id')::uuid;
  IF v_result->>'success' IS DISTINCT FROM 'true' OR v_message_id IS NULL THEN
    RAISE EXCEPTION 'Message Persistence Was Not Confirmed' USING ERRCODE='23514';
  END IF;
  SELECT * INTO STRICT v_receipt FROM public.messenger_send_requests
   WHERE sender_id=p_sender_id AND request_id=p_request_id FOR UPDATE;
  IF v_receipt.message_id IS DISTINCT FROM v_message_id
     OR v_receipt.conversation_id IS DISTINCT FROM p_conversation_id THEN
    -- INSERT/UPDATE triggers can silently return NULL; a successful SQL call
    -- is not proof that the message and request receipt actually persisted.
    RAISE EXCEPTION 'Message Receipt Does Not Match Persisted Message' USING ERRCODE='23514';
  END IF;

  IF v_result->>'replayed'='true' THEN
    -- The durable IDs survive ordinary notification/outbox retention. Never
    -- recreate an old event merely because those delivery rows were pruned.
    -- NULL is a pre-rollout receipt, not permission to backfill old messages.
    RETURN v_result || jsonb_build_object(
      'notifications_committed',v_receipt.notification_ids IS NOT NULL,
      'push_outbox_ids',to_jsonb(COALESCE(v_receipt.notification_ids,ARRAY[]::uuid[])));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.social_messages m WHERE m.id=v_message_id
      AND m.sender_id=p_sender_id AND m.conversation_id=p_conversation_id
      AND m.request_id=p_request_id AND m.content=p_content
      AND COALESCE(m.message_type,'text')=COALESCE(NULLIF(p_message_type,''),'text')
  ) THEN
    RAISE EXCEPTION 'Message Payload Was Not Persisted' USING ERRCODE='23514';
  END IF;

  IF NOT v_call_receipt THEN
    SELECT COALESCE(NULLIF(p.username,''),'Someone'),p.avatar_url
      INTO v_name,v_avatar FROM public.profiles p WHERE p.id=p_sender_id;
    v_title := left('Message from '||COALESCE(v_name,'Someone'),120);
    v_url := '/hub/messenger?c='||p_conversation_id::text;

    FOR v_recipient IN
      SELECT p.user_id FROM public.social_conversation_participants p
       WHERE p.conversation_id=p_conversation_id AND p.user_id<>p_sender_id
       ORDER BY p.user_id FOR SHARE
    LOOP
      -- The real visibility predicate excludes deleted or private document
      -- messages. No client-supplied recipient list or display identity is used.
      IF NOT public.fn_messenger_message_visible_to(v_message_id,v_recipient) THEN
        CONTINUE;
      END IF;
      v_notification_id := md5('messenger-message-notification:'||
        v_message_id::text||':'||v_recipient::text)::uuid;

      INSERT INTO public.notifications
        (id,user_id,type,title,message,action_url,link,data,actor_id,read,is_read)
      VALUES
        (v_notification_id,v_recipient,'new_message',v_title,p_notification_preview,v_url,v_url,
         jsonb_build_object('conversationId',p_conversation_id,'senderId',p_sender_id,
                            'message_id',v_message_id,'_push','message_receipt'),
         p_sender_id,false,false);
      IF NOT EXISTS (
        SELECT 1 FROM public.notifications n WHERE n.id=v_notification_id
         AND n.user_id=v_recipient AND n.type='new_message' AND n.actor_id=p_sender_id
         AND n.data->>'message_id'=v_message_id::text
         AND n.data->>'conversationId'=p_conversation_id::text
         AND n.data->>'_push'='message_receipt'
         AND n.title=v_title AND n.message=p_notification_preview
      ) THEN
        RAISE EXCEPTION 'Message Notification Was Not Persisted' USING ERRCODE='23514';
      END IF;

      -- The marker suppresses the best-effort generic mirror. This original
      -- event creates one authoritative queue row, without the generic cap.
      -- The existing inline/dispatcher gate still owns consent and preferences.
      INSERT INTO public.push_outbox
        (id,recipient_user_id,title,body,url,event,tag,icon_url,status,related_entity_id)
      VALUES
        (v_notification_id,v_recipient,v_title,p_notification_preview,v_url,
         'new_message','msg-'||p_conversation_id::text,v_avatar,'pending',v_notification_id);
      IF NOT EXISTS (
        SELECT 1 FROM public.push_outbox o WHERE o.id=v_notification_id
         AND o.related_entity_id=v_notification_id AND o.recipient_user_id=v_recipient
         AND o.event='new_message' AND o.status='pending'
         AND o.title=v_title AND o.body=p_notification_preview AND o.url=v_url
         AND o.tag='msg-'||p_conversation_id::text
         AND o.icon_url IS NOT DISTINCT FROM v_avatar
      ) THEN
        RAISE EXCEPTION 'Message Push Intent Was Not Persisted' USING ERRCODE='23514';
      END IF;
      v_ids := array_append(v_ids,v_notification_id);
    END LOOP;
  END IF;

  UPDATE public.messenger_send_requests SET notification_ids=v_ids
   WHERE sender_id=p_sender_id AND request_id=p_request_id AND message_id=v_message_id;
  IF NOT EXISTS (
    SELECT 1 FROM public.messenger_send_requests r
     WHERE r.sender_id=p_sender_id AND r.request_id=p_request_id
       AND r.message_id=v_message_id AND r.notification_ids IS NOT DISTINCT FROM v_ids
  ) THEN
    RAISE EXCEPTION 'Message Delivery Receipt Was Not Persisted' USING ERRCODE='23514';
  END IF;

  -- No exception swallowing: an intent-store failure rolls back this new
  -- message before success. Provider failure after commit cannot undo it.
  RETURN v_result || jsonb_build_object(
    'notifications_committed',true,'push_outbox_ids',to_jsonb(v_ids));
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_send_message_once(uuid,uuid,uuid,text,text,jsonb,text) FROM PUBLIC, anon, authenticated;
CREATE TRIGGER aa_notification_delivery_guard BEFORE INSERT OR UPDATE ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.fn_notification_delivery_guard();
