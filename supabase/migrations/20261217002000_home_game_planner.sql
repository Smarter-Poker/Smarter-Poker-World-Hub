-- TIER: 3. AUTHOR: Home Games. AFFECTS: planning and invitations. IRREVERSIBLE: no.
-- Separate event-only guidance from listing fields. A public group is not a public roster.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $pre$
BEGIN
 IF to_regprocedure('public.join_home_group(uuid,uuid,text)') IS NULL OR
 to_regprocedure('public.fn_hg_caller_display_name(uuid)') IS NULL OR
 EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN ('hg_planner','hg_plan_join','hg_plan_ops'))
 THEN RAISE EXCEPTION 'pre-flight failed: planning prerequisites or drift'; END IF;
END $pre$;

CREATE TABLE public.hg_host_library(
 group_id uuid PRIMARY KEY REFERENCES public.commander_home_groups(id) ON DELETE CASCADE,
 house text NOT NULL DEFAULT '', welcome text NOT NULL DEFAULT '', templates jsonb NOT NULL DEFAULT '{}',
 venues jsonb NOT NULL DEFAULT '{}', updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.hg_plans(
 game_id uuid PRIMARY KEY REFERENCES public.commander_home_games(id) ON DELETE CASCADE,
 location_name text, address text, directions text, audience text NOT NULL CHECK(audience IN ('members','confirmed','individual')),
 hours int NOT NULL CHECK(hours BETWEEN 0 AND 168), allowed uuid[] NOT NULL DEFAULT '{}',
 helper uuid, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.hg_discussion(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), group_id uuid NOT NULL REFERENCES public.commander_home_groups(id) ON DELETE CASCADE,
 game_id uuid REFERENCES public.commander_home_games(id) ON DELETE CASCADE, author uuid REFERENCES public.commander_home_members(id) ON DELETE SET NULL,
 channel text NOT NULL CHECK(channel IN ('game','hosts','audit','updates')), body text NOT NULL CHECK(length(body) BETWEEN 1 AND 1000),
 pinned boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hg_discussion_group ON public.hg_discussion(group_id,channel,created_at DESC);
CREATE INDEX hg_discussion_event ON public.hg_discussion(game_id,created_at DESC);
CREATE INDEX hg_discussion_author ON public.hg_discussion(author);
CREATE TABLE public.hg_opinions(
 game_id uuid NOT NULL REFERENCES public.commander_home_games(id) ON DELETE CASCADE,
 player uuid NOT NULL REFERENCES public.commander_home_members(id) ON DELETE CASCADE,
 organized boolean NOT NULL, accurate boolean NOT NULL, repeat_visit boolean NOT NULL, PRIMARY KEY(game_id,player)
);
CREATE INDEX hg_opinions_player ON public.hg_opinions(player);
CREATE TABLE public.hg_invitations(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), group_id uuid NOT NULL REFERENCES public.commander_home_groups(id) ON DELETE CASCADE,
 creator uuid NOT NULL, digest bytea NOT NULL UNIQUE, expires_at timestamptz NOT NULL, revoked boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(), redeemed boolean NOT NULL DEFAULT false
);
CREATE INDEX hg_invitations_group ON public.hg_invitations(group_id,created_at DESC);
ALTER TABLE public.hg_host_library ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hg_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hg_discussion ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hg_opinions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hg_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.hg_host_library,public.hg_plans,public.hg_discussion,public.hg_opinions,public.hg_invitations FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.hg_plan_join(p_key uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE viewer uuid:=auth.uid(); invitation public.hg_invitations; result jsonb; credential text;
BEGIN
 IF viewer IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
 SELECT * INTO invitation FROM public.hg_invitations WHERE digest=sha256(convert_to(p_key::text,'UTF8')) FOR UPDATE;
 IF NOT FOUND OR invitation.revoked OR invitation.redeemed OR invitation.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'LINK_UNAVAILABLE'; END IF;
 SELECT invite_code INTO credential FROM public.commander_home_groups WHERE id=invitation.group_id AND is_active AND owner_id=invitation.creator;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM public.commander_home_members WHERE group_id=invitation.group_id AND user_id=viewer AND status IN('banned','declined')) THEN RAISE EXCEPTION 'LINK_UNAVAILABLE'; END IF;
 IF EXISTS(SELECT 1 FROM public.commander_home_members WHERE group_id=invitation.group_id AND user_id=viewer AND status IN('approved','pending')) THEN RAISE EXCEPTION 'ALREADY_REQUESTED'; END IF;
 result:=public.join_home_group(invitation.group_id,viewer,credential);
 IF (result->>'success') IS DISTINCT FROM 'true' OR coalesce(result->>'status','') NOT IN ('approved','pending') THEN RAISE EXCEPTION 'JOIN_UNAVAILABLE'; END IF;
 UPDATE public.hg_invitations SET redeemed=true WHERE id=invitation.id;
 RETURN jsonb_build_object('status',result->>'status','group',invitation.group_id);
END $$;
REVOKE ALL ON FUNCTION public.hg_plan_join(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.hg_plan_join(uuid) TO authenticated;

CREATE FUNCTION public.hg_planner(p_group uuid,p_game uuid DEFAULT NULL,p_action text DEFAULT 'read',p_data jsonb DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE
 viewer uuid:=auth.uid(); own uuid; membership uuid; staff boolean; evt public.commander_home_games; plan public.hg_plans; lib public.hg_host_library;
 starts timestamptz; room_zone text; running boolean:=false; helper boolean:=false; admitted boolean:=false; attended boolean:=false;
 chosen uuid:=nullif(p_data->>'helper','')::uuid; thread text:=coalesce(p_data->>'channel','game');
 message_body text:=trim(p_data->>'body'); label_ text:=trim(p_data->>'name'); target uuid:=nullif(p_data->>'id','')::uuid;
 permitted uuid[]; ticket uuid; note text; feedback jsonb; event_list jsonb; summary jsonb; records jsonb;
BEGIN
 IF viewer IS NULL OR p_data IS NULL OR octet_length(p_data::text)>16000 OR p_action IS NULL THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
 IF p_action<>'read' THEN PERFORM pg_advisory_xact_lock(hashtextextended('planner:'||p_group,0)); END IF;
 SELECT owner_id,timezone INTO own,room_zone FROM public.commander_home_groups WHERE id=p_group AND is_active;
 IF own IS NULL OR (own<>viewer AND NOT EXISTS(SELECT 1 FROM public.commander_home_members WHERE group_id=p_group AND user_id=viewer AND status='approved')) THEN RAISE EXCEPTION 'MEMBERS_ONLY'; END IF;
 SELECT id INTO membership FROM public.commander_home_members WHERE group_id=p_group AND user_id=viewer AND status='approved';
 IF membership IS NULL AND p_action<>'read' THEN RAISE EXCEPTION 'MEMBERS_ONLY'; END IF;
 staff:=viewer=own OR EXISTS(SELECT 1 FROM public.commander_home_members WHERE group_id=p_group AND user_id=viewer AND status='approved' AND role='admin');
 SELECT * INTO lib FROM public.hg_host_library WHERE group_id=p_group;
 IF p_game IS NOT NULL THEN
   SELECT * INTO evt FROM public.commander_home_games WHERE id=p_game AND group_id=p_group;
   IF NOT FOUND THEN RAISE EXCEPTION 'GAME_UNAVAILABLE'; END IF;
   starts:=(evt.scheduled_date+coalesce(evt.start_time,time '19:00')) AT TIME ZONE coalesce(nullif(evt.timezone,''),nullif(room_zone,''),'America/Chicago');
   running:=evt.status='in_progress' OR (evt.status IN ('scheduled','confirmed') AND starts+interval '12 hours'>now());
   SELECT * INTO plan FROM public.hg_plans WHERE game_id=p_game;
   helper:=running AND coalesce(plan.helper=viewer,false);
   admitted:=running AND (staff OR helper OR ((plan.hours=0 OR now()>=starts-make_interval(hours=>plan.hours)) AND
     (plan.audience='members' OR (plan.audience='individual' AND viewer=ANY(plan.allowed)) OR
     (plan.audience='confirmed' AND EXISTS(SELECT 1 FROM public.commander_home_rsvps WHERE game_id=p_game AND user_id=viewer AND response='yes' AND is_confirmed)))));
   attended:=evt.status='completed' AND EXISTS(SELECT 1 FROM public.commander_home_rsvps WHERE game_id=p_game AND user_id=viewer AND checked_in_at IS NOT NULL);
 END IF;
 IF p_action='read' THEN
   SELECT coalesce(jsonb_agg(a),'[]') INTO event_list FROM (
     SELECT id,title,scheduled_date,status,start_time FROM public.commander_home_games
     WHERE group_id=p_group AND (status IN ('in_progress','completed') OR (status IN ('scheduled','confirmed') AND scheduled_date>=current_date-1))
     ORDER BY CASE status WHEN 'in_progress' THEN 1 WHEN 'completed' THEN 3 ELSE 2 END,
       CASE WHEN status='completed' THEN scheduled_date END DESC, scheduled_date,start_time LIMIT 60) a;
   SELECT coalesce(jsonb_agg(row_),'[]') INTO records FROM (
     SELECT d.id,d.channel,d.body,d.created_at,d.pinned,d.author=membership mine,public.fn_hg_caller_display_name((SELECT user_id FROM public.commander_home_members m WHERE m.id=d.author AND m.group_id=p_group)) AS author
     FROM public.hg_discussion d WHERE d.group_id=p_group AND
       ((d.game_id=p_game AND d.channel='game') OR (d.channel='updates' AND (d.game_id IS NULL OR d.game_id=p_game))
          OR (d.channel IN('hosts','audit') AND staff))
     ORDER BY d.pinned DESC,d.created_at DESC LIMIT 80) row_;
   IF staff THEN
     SELECT jsonb_build_object('games',count(*),'completed',count(*) FILTER(WHERE status='completed'),
       'cancelled',count(*) FILTER(WHERE status='cancelled'),
       'confirmed',(SELECT count(*) FROM public.commander_home_rsvps r JOIN public.commander_home_games e ON e.id=r.game_id
         WHERE e.group_id=p_group AND e.scheduled_date>=current_date-90 AND r.response='yes' AND r.is_confirmed),
       'checked',(SELECT count(*) FROM public.commander_home_rsvps r JOIN public.commander_home_games e ON e.id=r.game_id
         WHERE e.group_id=p_group AND e.scheduled_date>=current_date-90 AND r.checked_in_at IS NOT NULL),
       'repeat',(SELECT count(*) FROM (SELECT r.user_id FROM public.commander_home_rsvps r JOIN public.commander_home_games e ON e.id=r.game_id
         WHERE e.group_id=p_group AND e.scheduled_date>=current_date-90 AND r.checked_in_at IS NOT NULL GROUP BY r.user_id HAVING count(*)>1) a))
       INTO summary FROM public.commander_home_games WHERE group_id=p_group AND scheduled_date>=current_date-90;
     SELECT jsonb_build_object('responses',count(*),'organized',count(*) FILTER(WHERE organized),
       'accurate',count(*) FILTER(WHERE accurate),'returning',count(*) FILTER(WHERE repeat_visit))
       INTO feedback FROM public.hg_opinions WHERE game_id=p_game HAVING count(*)>=5;
   END IF;
   RETURN jsonb_build_object('staff',staff,'owner',viewer=own,'helper',helper,'games',event_list,'messages',records,
     'rules',lib.house,'welcome',lib.welcome,'active',running,'attended',attended,'summary',summary,'feedback',feedback,
     'answered',EXISTS(SELECT 1 FROM public.hg_opinions WHERE game_id=p_game AND player=viewer),
     'canSee',coalesce(admitted,false),'arrival',CASE WHEN admitted AND plan.game_id IS NOT NULL THEN jsonb_build_object('name',plan.location_name,'address',plan.address,'directions',plan.directions) END,
     'setup',CASE WHEN staff AND running THEN to_jsonb(plan) END,
     'helpers',CASE WHEN staff THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',user_id,'name',public.fn_hg_caller_display_name(user_id))),'[]') FROM public.commander_home_members WHERE group_id=p_group AND status='approved' AND user_id IS NOT NULL) END,
     'templates',CASE WHEN staff THEN coalesce(lib.templates,'{}') END,'venues',CASE WHEN viewer=own THEN coalesce(lib.venues,'{}') END,
     'links',CASE WHEN viewer=own THEN (SELECT coalesce(jsonb_agg(a),'[]') FROM (SELECT id,expires_at,revoked,redeemed,created_at FROM public.hg_invitations WHERE group_id=p_group ORDER BY created_at DESC LIMIT 20) a) END,
     'visits',(SELECT count(*) FROM public.commander_home_rsvps r JOIN public.commander_home_games e ON e.id=r.game_id WHERE e.group_id=p_group AND r.user_id=viewer AND r.checked_in_at IS NOT NULL));
 ELSIF p_action='feedback' THEN
   IF NOT attended THEN RAISE EXCEPTION 'ATTENDANCE_REQUIRED'; END IF;
   INSERT INTO public.hg_opinions VALUES(p_game,membership,(p_data->>'organized')::boolean,(p_data->>'accurate')::boolean,(p_data->>'again')::boolean) ON CONFLICT DO NOTHING;
   RETURN jsonb_build_object('success',true);
 ELSIF p_action='say' THEN
   IF thread NOT IN ('game','hosts','updates') OR (thread='game' AND running IS NOT TRUE) OR (thread='hosts' AND NOT staff)
     OR (thread='updates' AND NOT (staff OR helper)) OR coalesce(length(message_body),0) NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
   IF EXISTS(SELECT 1 FROM public.hg_discussion WHERE group_id=p_group AND author=membership AND channel=thread AND game_id IS NOT DISTINCT FROM (CASE WHEN thread='hosts' THEN NULL ELSE p_game END) AND body=message_body AND created_at>now()-interval '1 minute')
     THEN RETURN jsonb_build_object('success',true); END IF;
   IF (SELECT count(*) FROM public.hg_discussion WHERE group_id=p_group AND author=membership AND created_at>now()-interval '1 minute')>=15 THEN RAISE EXCEPTION 'WAIT_A_MINUTE'; END IF;
   INSERT INTO public.hg_discussion(group_id,game_id,author,channel,body) VALUES(p_group,CASE WHEN thread='hosts' THEN NULL ELSE p_game END,membership,thread,message_body);
   RETURN jsonb_build_object('success',true);
 ELSIF p_action IN ('pin','delete') THEN
   IF p_action='pin' AND NOT staff THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
   IF p_action='pin' THEN
     UPDATE public.hg_discussion SET pinned=coalesce((p_data->>'on')::boolean,false) WHERE id=target AND group_id=p_group AND channel<>'audit';
   ELSE
     DELETE FROM public.hg_discussion WHERE id=target AND group_id=p_group AND channel<>'audit' AND (staff OR author=membership);
   END IF;
   IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
   note:='Message Moderated';
 ELSIF NOT staff THEN RAISE EXCEPTION 'HOST_REQUIRED';
 ELSIF p_action='plan' AND running THEN
   IF chosen IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.commander_home_members WHERE group_id=p_group AND user_id=chosen AND status='approved') THEN RAISE EXCEPTION 'INVALID_HELPER'; END IF;
   SELECT coalesce(array_agg(DISTINCT x::uuid),'{}') INTO permitted FROM jsonb_array_elements_text(coalesce(p_data->'allowed','[]')) t(x)
     WHERE EXISTS(SELECT 1 FROM public.commander_home_members WHERE group_id=p_group AND user_id=x::uuid AND status='approved');
   INSERT INTO public.hg_plans(game_id,location_name,address,directions,audience,hours,allowed,helper)
   VALUES(p_game,left(label_,80),left(trim(p_data->>'address'),300),left(trim(p_data->>'directions'),1000),p_data->>'audience',(p_data->>'hours')::int,permitted,chosen)
   ON CONFLICT(game_id) DO UPDATE SET location_name=excluded.location_name,address=excluded.address,directions=excluded.directions,
     audience=excluded.audience,hours=excluded.hours,allowed=excluded.allowed,helper=excluded.helper,updated_at=now();
   note:='Arrival And Backup Settings Updated';
 ELSIF p_action='rules' THEN
   INSERT INTO public.hg_host_library(group_id,house,welcome) VALUES(p_group,left(coalesce(p_data->>'rules',''),2500),left(coalesce(p_data->>'welcome',''),500))
     ON CONFLICT(group_id) DO UPDATE SET house=excluded.house,welcome=excluded.welcome,updated_at=now();
   note:='Welcome And Rules Updated';
 ELSIF p_action IN ('template','venue','forget_template','forget_venue') THEN
   IF coalesce(length(label_),0) NOT BETWEEN 1 AND 60 OR label_ IN ('__proto__','constructor','prototype') OR (p_action LIKE '%venue' AND own<>viewer) THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
   INSERT INTO public.hg_host_library(group_id) VALUES(p_group) ON CONFLICT DO NOTHING;
   IF p_action='template' AND NOT coalesce(
     (p_data->>'min_players')::int BETWEEN 2 AND (p_data->>'max_players')::int
     AND (p_data->>'max_players')::int <= 100 AND (p_data->>'guest_limit')::int BETWEEN 0 AND 10
     AND p_data->>'scheduled_time' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$',false) THEN RAISE EXCEPTION 'INVALID_TEMPLATE'; END IF;
   IF p_action IN ('template','forget_template') THEN
     UPDATE public.hg_host_library SET templates=CASE WHEN p_action='template' THEN templates||jsonb_build_object(label_,jsonb_build_object(
       'title',left(p_data->>'title',120),'game_type',left(p_data->>'game_type',40),'stakes',left(p_data->>'stakes',40),
       'scheduled_time',left(p_data->>'scheduled_time',5),'min_players',(p_data->>'min_players')::int,'max_players',(p_data->>'max_players')::int,
       'guest_limit',(p_data->>'guest_limit')::int,'allow_guests',(p_data->>'allow_guests')::boolean,'notes',left(p_data->>'notes',2000),'food_drinks',left(p_data->>'food_drinks',500))) ELSE templates-label_ END,updated_at=now() WHERE group_id=p_group;
   ELSE
     UPDATE public.hg_host_library SET venues=CASE WHEN p_action='venue' THEN venues||jsonb_build_object(label_,jsonb_build_object('name',label_,'address',left(p_data->>'address',300),'directions',left(p_data->>'directions',1000))) ELSE venues-label_ END,updated_at=now() WHERE group_id=p_group;
   END IF;
   IF EXISTS(SELECT 1 FROM public.hg_host_library WHERE group_id=p_group AND octet_length(templates::text)+octet_length(venues::text)>60000) THEN RAISE EXCEPTION 'LIBRARY_FULL'; END IF;
   note:='Host Library Updated';
 ELSIF p_action='invite' AND viewer=own THEN
   IF (SELECT count(*) FROM public.hg_invitations WHERE group_id=p_group AND created_at>now()-interval '1 hour')>=50 THEN RAISE EXCEPTION 'INVITATION_LIMIT'; END IF;
   ticket:=gen_random_uuid();
   INSERT INTO public.hg_invitations(group_id,creator,digest,expires_at) VALUES(p_group,viewer,sha256(convert_to(ticket::text,'UTF8')),now()+make_interval(hours=>greatest(1,least(168,(p_data->>'hours')::int))));
   note:='One-Time Invite Created';
 ELSIF p_action='revoke' AND viewer=own THEN
   UPDATE public.hg_invitations SET revoked=true WHERE id=target AND group_id=p_group;
   IF NOT FOUND THEN RAISE EXCEPTION 'LINK_UNAVAILABLE'; END IF;
   note:='Invitation Revoked';
 ELSE RAISE EXCEPTION 'NOT_ALLOWED';
 END IF;
 INSERT INTO public.hg_discussion(group_id,game_id,author,channel,body) VALUES(p_group,p_game,membership,'audit',note);
 RETURN jsonb_build_object('success',true,'ticket',ticket);
END $$;
REVOKE ALL ON FUNCTION public.hg_planner(uuid,uuid,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.hg_planner(uuid,uuid,text,jsonb) TO authenticated;

CREATE FUNCTION public.hg_plan_ops() RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT jsonb_build_object('games',(SELECT count(*) FROM public.commander_home_groups WHERE is_active),
   'hosts',(SELECT count(DISTINCT owner_id) FROM public.commander_home_groups WHERE is_active),
   'memberships',(SELECT count(*) FROM public.commander_home_members WHERE status='approved'),
   'pending',(SELECT count(*) FROM public.commander_home_members WHERE status='pending'),
   'reservations',(SELECT count(*) FROM public.commander_home_seat_reservations WHERE status='reserved'),
   'live',(SELECT count(*) FROM public.commander_home_games WHERE status='in_progress'),
   'today',(SELECT count(*) FROM public.commander_home_games e JOIN public.commander_home_groups g ON g.id=e.group_id
     WHERE e.scheduled_date=(now() AT TIME ZONE coalesce(nullif(e.timezone,''),nullif(g.timezone,''),'America/Chicago'))::date AND e.status<>'cancelled'),
   'inactive',(SELECT count(*) FROM public.commander_home_groups WHERE is_active AND greatest(created_at,last_activity_at)<now()-interval '45 days'),
   'invites',(SELECT count(*) FROM public.hg_invitations WHERE created_at>=now()-interval '30 days'),
   'accepted',(SELECT count(*) FROM public.hg_invitations WHERE created_at>=now()-interval '30 days' AND redeemed),
   'reports',(SELECT count(*) FROM public.commander_home_content_reports WHERE status='pending'))
$$;
REVOKE ALL ON FUNCTION public.hg_plan_ops() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hg_plan_ops() TO service_role;
DO $post$
BEGIN
 IF has_function_privilege('anon','public.hg_planner(uuid,uuid,text,jsonb)','EXECUTE') OR
 has_function_privilege('anon','public.hg_plan_join(uuid)','EXECUTE') OR
 has_function_privilege('authenticated','public.hg_plan_ops()','EXECUTE') OR
 has_table_privilege('authenticated','public.hg_plans','SELECT')
 THEN RAISE EXCEPTION 'post-apply assertion failed: planner'; END IF;
END $post$;
NOTIFY pgrst,'reload schema';
COMMIT;
-- ROLLBACK: after exporting any newly created planning data, in dependency order:
-- BEGIN;
-- DROP FUNCTION public.hg_plan_ops();
-- DROP FUNCTION public.hg_plan_join(uuid);
-- DROP FUNCTION public.hg_planner(uuid,uuid,text,jsonb);
-- DROP TABLE public.hg_invitations,public.hg_opinions,public.hg_discussion,public.hg_plans,public.hg_host_library;
-- COMMIT;
