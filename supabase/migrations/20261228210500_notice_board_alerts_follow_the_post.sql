-- 20261228210500_notice_board_alerts_follow_the_post.sql
-- TIER: 2   AFFECTS: who is notified about the club Notice Board
-- IRREVERSIBLE: no (no row is changed)
--
-- WHY (Dan, 2026-12-28): "agents should not get push notifications for this
-- message board, unless they post to it ... every can read and see it, but only
-- the posters or agents tagged get a notification", and "admin's get 100% of
-- notifications". A Confirm Campaign reminder went to every member who had not
-- confirmed, and a message sent into the board's own conversation would have
-- gone to all of them. Admins heard only about posts they took part in.
--
-- HOW: one rule, fn_notice_alert_allowed, checked where every notification is
-- written (fn_notification_delivery_guard), so no sender can go round it:
--   admin                       everything posted
--   everyone else on the board  a post they wrote, replied to or are tagged on
--   nobody                      their own action, or a post they may not read
-- A person's own notification settings still win: they run after this.
-- fn_notice_tell_admins writes the admins' copies; 20261228210600 attaches it.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';

DO $pin$
DECLARE r record;
BEGIN
 FOR r IN SELECT * FROM (VALUES
  ('public.fn_club_notice_board(uuid,uuid,text,jsonb)', 'b47c8f0e565d38d4e39858cb8418ee76'),
  ('public.fn_notification_delivery_guard()', 'd90989c39ed70548142615830376484a'),
  ('public.fn_send_message_once(uuid,uuid,uuid,text,text,jsonb,text)', '7ecdbc416eecefcde54f8af338e0d8dd')) v(signature, body)
 LOOP
  IF md5(pg_get_functiondef(to_regprocedure(r.signature))) IS DISTINCT FROM r.body THEN
   RAISE EXCEPTION '% changed since it was read. Review before replacing.', r.signature;
  END IF;
 END LOOP;
 IF to_regprocedure('public.fn_notice_alert_allowed(uuid,uuid,uuid)') IS NOT NULL
  OR to_regprocedure('public.fn_notice_tell_admins()') IS NOT NULL THEN
  RAISE EXCEPTION 'The Notice Board alert functions already exist';
 END IF;
END $pin$;

CREATE FUNCTION public.fn_notice_alert_allowed(p_notice uuid, p_user uuid, p_actor uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
 SELECT EXISTS (SELECT 1 FROM public.club_notice_board n
  WHERE n.id = p_notice AND NOT n.is_deleted AND p_user IS DISTINCT FROM p_actor
   AND public.fn_notice_visible_to(n.club_id, p_user, n.cashout_id, n.status)
   AND (n.author_id = p_user
    OR p_user = ANY (COALESCE(n.mentions, '{}'::uuid[]))
    OR public.fn_club_notice_role(n.club_id, p_user) = 'admin'
    OR EXISTS (SELECT 1 FROM public.club_notice_board_replies rp
     WHERE rp.notice_id = n.id AND rp.author_id = p_user AND NOT rp.is_deleted)))
$function$;

-- One alert to each admin when a notice, poll or payout goes up, whoever or
-- whatever posted it. A scheduled one counts when it goes out. A tagged admin is
-- told by the tag. An alert that fails never undoes the post or the payout.
CREATE FUNCTION public.fn_notice_tell_admins()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
DECLARE v_actor uuid; v_club text; v_title text;
BEGIN
 IF NEW.is_deleted OR (TG_OP = 'INSERT' AND NEW.scheduled_for IS NOT NULL)
  OR (TG_OP = 'UPDATE' AND NOT (OLD.scheduled_for IS NOT NULL AND OLD.mentions_dispatched_at IS NULL
   AND NEW.mentions_dispatched_at IS NOT NULL)) THEN
  RETURN NULL;
 END IF;
 BEGIN
  v_actor := COALESCE(NULLIF(current_setting('app.notice_actor', true), '')::uuid, NEW.author_id);
  SELECT COALESCE(NULLIF(btrim(c.name), ''), 'Your Club') INTO v_club FROM public.clubs c WHERE c.id = NEW.club_id;
  v_title := CASE WHEN public.fn_notice_is_payout(NEW.cashout_id, NEW.status) THEN 'New Payout Notice'
   WHEN NEW.poll IS NOT NULL THEN 'New Poll' ELSE 'New Club Notice' END || ' · ' || v_club;
  INSERT INTO public.notifications (user_id, actor_id, type, title, message, data, metadata, read, action_url)
  SELECT m.user_id, v_actor, 'notice_board_mention', v_title,
   COALESCE(NULLIF(btrim(public.fn_notify_display_name(NEW.author_id)), ''), 'Club Management') || ': ' || left(NEW.content, 180),
   d.body, d.body, false,
   '/hub/messenger?clubId=' || NEW.club_id::text || '&folder=notice-board&noticeId=' || NEW.id::text
  FROM public.club_members m
  CROSS JOIN (SELECT jsonb_build_object('club_id', NEW.club_id, 'notice_id', NEW.id, 'admin_alert', true) AS body) d
  WHERE m.club_id = NEW.club_id AND m.role = 'admin'
   AND m.user_id IS DISTINCT FROM NEW.author_id AND m.user_id IS DISTINCT FROM v_actor
   AND NOT m.user_id = ANY (COALESCE(NEW.mentions, '{}'::uuid[]))
   AND public.fn_club_notice_role(NEW.club_id, m.user_id) = 'admin';
 EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Notice Board admin alert for % was not written: %', NEW.id, SQLERRM;
 END;
 RETURN NULL;
END $function$;

REVOKE ALL ON FUNCTION public.fn_notice_alert_allowed(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_notice_tell_admins() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_notice_alert_allowed(uuid, uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_notice_tell_admins() TO service_role;

-- Three installed functions change only at the places named here. Each old text
-- must appear exactly once, or nothing is installed.
DO $patch$
DECLARE v_sig regprocedure; v_def text; e record; v_seen integer;
BEGIN
 FOREACH v_sig IN ARRAY ARRAY['public.fn_club_notice_board(uuid,uuid,text,jsonb)'::regprocedure,
  'public.fn_notification_delivery_guard()'::regprocedure,
  'public.fn_send_message_once(uuid,uuid,uuid,text,text,jsonb,text)'::regprocedure]
 LOOP
  v_def := pg_get_functiondef(v_sig);
  FOR e IN SELECT * FROM (VALUES
   -- Who is acting, for fn_notice_tell_admins (publish now is not always the author)
   (1, 'fn_club_notice_board', $o$  v_manages := v_role IN ('owner', 'co_owner', 'admin');
$o$, $n$  v_manages := v_role IN ('owner', 'co_owner', 'admin');
  PERFORM set_config('app.notice_actor', p_actor::text, true);
$n$),
   -- Admins hear every reply
   (2, 'fn_club_notice_board', $o$          WHERE rp.notice_id = v_id AND rp.club_id = p_club AND NOT rp.is_deleted
        ) participants$o$, $n$          WHERE rp.notice_id = v_id AND rp.club_id = p_club AND NOT rp.is_deleted
          UNION
          SELECT m.user_id AS uid FROM public.club_members m WHERE m.club_id = p_club AND m.role = 'admin'
        ) participants$n$),
   -- A reminder reaches the people the post is about, not the whole board
   (3, 'fn_club_notice_board', $o$        AND public.fn_notice_visible_to(p_club, m.user_id, v_old.cashout_id, v_old.status)
        AND NOT EXISTS ($o$, $n$        AND public.fn_notice_alert_allowed(v_id, m.user_id, p_actor)
        AND NOT EXISTS ($n$),
   -- Publish now, in the minutes between a notice falling due and the job
   -- sending it, dropped its tags
   (4, 'fn_club_notice_board', $o$IF v_old.scheduled_for IS NOT NULL AND v_old.scheduled_for > v_now AND v_old.mentions_dispatched_at IS NULL$o$,
    $n$IF v_old.scheduled_for IS NOT NULL AND v_old.mentions_dispatched_at IS NULL$n$),
   (5, 'fn_notification_delivery_guard', $o$  IF actor_ IS NOT NULL AND actor_ IS DISTINCT FROM NEW.user_id
     AND public.fn_ca_is_fixture_account(actor_)$o$, $n$  -- Notice Board: only the people a post is about, and club admins.
  IF NEW.type IN ('notice_board_mention','notice_board_reply') AND NOT public.fn_notice_alert_allowed(
    CASE WHEN NEW.data->>'notice_id' ~* '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
     THEN (NEW.data->>'notice_id')::uuid END, NEW.user_id, NEW.actor_id) THEN RETURN NULL; END IF;
  IF actor_ IS NOT NULL AND actor_ IS DISTINCT FROM NEW.user_id
     AND public.fn_ca_is_fixture_account(actor_)$n$),
   -- A message in the board's own conversation is read by all, alerted to admins
   (6, 'fn_send_message_once', $o$      IF NOT public.fn_messenger_message_visible_to(v_message_id,v_recipient) THEN
$o$, $n$      IF NOT public.fn_messenger_message_visible_to(v_message_id,v_recipient)
         OR EXISTS (SELECT 1 FROM public.club_messenger_staff_notice_groups g
           WHERE g.conversation_id=p_conversation_id
             AND public.fn_club_notice_role(g.club_id,v_recipient) IS DISTINCT FROM 'admin') THEN
$n$)) v(step, target, old_text, new_text)
   WHERE v.target = (SELECT p.proname FROM pg_proc p WHERE p.oid = v_sig) ORDER BY step
  LOOP
   v_seen := (length(v_def) - length(replace(v_def, e.old_text, ''))) / length(e.old_text);
   IF v_seen <> 1 THEN RAISE EXCEPTION 'Notice Board alerts step % matched % times, expected 1', e.step, v_seen; END IF;
   v_def := replace(v_def, e.old_text, e.new_text);
  END LOOP;
  EXECUTE v_def;
 END LOOP;
END $patch$;

DO $verify$
BEGIN
 IF has_function_privilege('authenticated', 'public.fn_notice_alert_allowed(uuid,uuid,uuid)', 'EXECUTE')
  OR has_function_privilege('authenticated', 'public.fn_club_notice_board(uuid,uuid,text,jsonb)', 'EXECUTE')
  OR has_function_privilege('authenticated', 'public.fn_send_message_once(uuid,uuid,uuid,text,text,jsonb,text)', 'EXECUTE') THEN
  RAISE EXCEPTION 'A Notice Board function is open to the wrong role';
 END IF;
END $verify$;
COMMIT;
