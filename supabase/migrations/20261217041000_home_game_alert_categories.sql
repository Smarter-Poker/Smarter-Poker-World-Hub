-- TIER: 3. AUTHOR: Home Games. AFFECTS: optional game alerts and category consent.
-- IRREVERSIBLE: no. WHY: A four-column lookup bound positionally to three
-- variables shifted the headline, copy and preference key. Map by name.
-- HOW: preserve existing opt-ins, delivery guards and duplicate suppression.
-- Existing alerts are never replayed or edited.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$
BEGIN
 IF md5(pg_get_functiondef('smarter_private.hg_match_notice(uuid,text,text,uuid,integer)'::regprocedure)) IS DISTINCT FROM 'bde6ece81a3cc711f0a64a447b03632e'
 THEN RAISE EXCEPTION 'Optional game alert source changed'; END IF;
END $pre$;
CREATE OR REPLACE FUNCTION smarter_private.hg_match_notice(e uuid, topic text, operation_ text, exclude_ uuid DEFAULT NULL::uuid, seat_ integer DEFAULT NULL::integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE g uuid; heading text; detail text; kind text;
BEGIN
 SELECT group_id INTO g FROM public.commander_home_games WHERE id=e AND status IN ('scheduled','confirmed','in_progress');
 IF NOT FOUND THEN RETURN; END IF;
 SELECT messages.title,messages.body,messages.category INTO heading,detail,kind FROM (VALUES
   ('confirmed','Game Is On','The Host Confirmed Your Game. Open For Details.','changed'),
   ('deadline','Decision Time','Review The Minimum And The Lineup In Game Night Mode.','changed'),
   ('friend','A Friend Is Playing','View Your Game Lineup.','rsvp'),
   ('preferred','Your Preferred Seat Opened','Check Availability Before Reserving.','available'),
   ('location','Game Location Updated','Review The New Details Before You Travel.','changed')
 ) AS messages(code,title,body,category) WHERE code=topic;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown notice'; END IF;
 INSERT INTO public.hg_alert_keys(group_id,operation) VALUES(g,operation_) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN; END IF;
 INSERT INTO public.notifications(user_id,type,title,message,link,data,read)
 SELECT b.user_id,CASE WHEN topic='preferred' THEN 'home_game_seat' ELSE 'home_game_reminder' END,
   heading,detail,'/hub/commander/home-games/'||g,jsonb_build_object('group_id',g,'game_id',e,'alert_kind',kind,
    'audience',topic,'purpose',topic),false
 FROM public.commander_home_members b JOIN public.hg_match_settings p ON p.member_id=b.id AND topic=ANY(p.topics)
 WHERE b.group_id=g AND b.user_id IS NOT NULL AND b.user_id IS DISTINCT FROM exclude_
 AND smarter_private.hg_match_eligible(e,b.user_id,topic)
 AND (topic<>'preferred' OR (
   EXISTS(SELECT 1 FROM public.hg_seat_preferences z WHERE z.group_id=g AND z.user_id=b.user_id AND z.preferred=seat_)
   AND NOT EXISTS(SELECT 1 FROM public.hg_alert_log l JOIN public.notifications n ON n.id=l.notification_id
    WHERE l.group_id=g AND l.kind='available' AND n.user_id=b.user_id AND n.data->>'game_id'=e::text AND l.created_at>now()-interval '15 minutes')))
 AND (topic<>'friend' OR EXISTS(SELECT 1 FROM public.friendships f WHERE f.status='accepted'
    AND ((f.user_id=b.user_id AND f.friend_id=exclude_) OR (f.friend_id=b.user_id AND f.user_id=exclude_))))
 AND (topic<>'friend' OR NOT EXISTS(SELECT 1 FROM public.hg_alert_log l JOIN public.notifications n ON n.id=l.notification_id
    WHERE l.group_id=g AND l.audience='friend' AND n.user_id=b.user_id AND n.data->>'game_id'=e::text));
END $function$
;
REVOKE ALL ON FUNCTION smarter_private.hg_match_notice(uuid,text,text,uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
DO $post$
BEGIN
 IF has_function_privilege('authenticated','smarter_private.hg_match_notice(uuid,text,text,uuid,integer)','EXECUTE')
    OR has_function_privilege('service_role','smarter_private.hg_match_notice(uuid,text,text,uuid,integer)','EXECUTE')
    OR has_function_privilege('anon','smarter_private.hg_match_notice(uuid,text,text,uuid,integer)','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected direct alert access'; END IF;
END $post$;
COMMIT;

-- ROLLBACK: restore the prior private function and preserve all data.
-- BEGIN;
-- CREATE OR REPLACE FUNCTION smarter_private.hg_match_notice(e uuid, topic text, operation_ text, exclude_ uuid DEFAULT NULL::uuid, seat_ integer DEFAULT NULL::integer)
--  RETURNS void
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'extensions'
-- AS $function$
-- DECLARE g uuid; heading text; detail text; kind text;
-- BEGIN
--  SELECT group_id INTO g FROM public.commander_home_games WHERE id=e AND status IN ('scheduled','confirmed','in_progress');
--  IF NOT FOUND THEN RETURN; END IF;
--  SELECT * INTO heading,detail,kind FROM (VALUES
--    ('confirmed','Game Is On','The Host Confirmed Your Game. Open For Details.','changed'),
--    ('deadline','Decision Time','Review The Minimum And The Lineup In Game Night Mode.','changed'),
--    ('friend','A Friend Is Playing','View Your Game Lineup.','rsvp'),
--    ('preferred','Your Preferred Seat Opened','Check Availability Before Reserving.','available'),
--    ('location','Game Location Updated','Review The New Details Before You Travel.','changed')
--  ) AS messages(code,title,body,category) WHERE code=topic;
--  IF NOT FOUND THEN RAISE EXCEPTION 'Unknown notice'; END IF;
--  INSERT INTO public.hg_alert_keys(group_id,operation) VALUES(g,operation_) ON CONFLICT DO NOTHING;
--  IF NOT FOUND THEN RETURN; END IF;
--  INSERT INTO public.notifications(user_id,type,title,message,link,data,read)
--  SELECT b.user_id,CASE WHEN topic='preferred' THEN 'home_game_seat' ELSE 'home_game_reminder' END,
--    heading,detail,'/hub/commander/home-games/'||g,jsonb_build_object('group_id',g,'game_id',e,'alert_kind',kind,
--     'audience',topic,'purpose',topic),false
--  FROM public.commander_home_members b JOIN public.hg_match_settings p ON p.member_id=b.id AND topic=ANY(p.topics)
--  WHERE b.group_id=g AND b.user_id IS NOT NULL AND b.user_id IS DISTINCT FROM exclude_
--  AND smarter_private.hg_match_eligible(e,b.user_id,topic)
--  AND (topic<>'preferred' OR (
--    EXISTS(SELECT 1 FROM public.hg_seat_preferences z WHERE z.group_id=g AND z.user_id=b.user_id AND z.preferred=seat_)
--    AND NOT EXISTS(SELECT 1 FROM public.hg_alert_log l JOIN public.notifications n ON n.id=l.notification_id
--     WHERE l.group_id=g AND l.kind='available' AND n.user_id=b.user_id AND n.data->>'game_id'=e::text AND l.created_at>now()-interval '15 minutes')))
--  AND (topic<>'friend' OR EXISTS(SELECT 1 FROM public.friendships f WHERE f.status='accepted'
--     AND ((f.user_id=b.user_id AND f.friend_id=exclude_) OR (f.friend_id=b.user_id AND f.user_id=exclude_))))
--  AND (topic<>'friend' OR NOT EXISTS(SELECT 1 FROM public.hg_alert_log l JOIN public.notifications n ON n.id=l.notification_id
--     WHERE l.group_id=g AND l.audience='friend' AND n.user_id=b.user_id AND n.data->>'game_id'=e::text));
-- END $function$
-- ;
-- REVOKE ALL ON FUNCTION smarter_private.hg_match_notice(uuid,text,text,uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
-- COMMIT;
