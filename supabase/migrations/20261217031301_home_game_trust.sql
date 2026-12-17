-- Tier 3. AUTHOR: Home Games. AFFECTS: admission checks, review holds and opt-in host insights.
-- Uses the canonical membership transition, preserving existing revocation and conversation triggers.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $pre$
BEGIN
 IF to_regclass('public.hg_member_changes') IS NULL OR to_regclass('public.friendships') IS NULL
 OR EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN
 ('hg_admission_ok','hg_admission_guard','hg_access_change','hg_filled','hg_trust'))
 THEN RAISE EXCEPTION 'admission prerequisites'; END IF;
END $pre$;

CREATE FUNCTION public.hg_admission_ok(g uuid,m uuid,u uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT NOT EXISTS (
  SELECT 1 FROM public.hg_admissions a JOIN public.commander_home_groups h ON h.id=a.group_id
  WHERE a.group_id=g AND h.owner_id<>u AND (
   (a.referral AND NOT EXISTS(
     SELECT 1 FROM public.hg_badges b JOIN public.commander_home_members r ON r.id=b.referred_by
     WHERE b.member_id=m AND r.group_id=g AND r.user_id<>u AND r.status='approved' AND r.banned_at IS NULL))
   OR (a.mutual AND NOT EXISTS(
    SELECT 1 FROM public.friendships f
    JOIN public.friendships k ON k.status='accepted' AND h.owner_id IN (k.user_id,k.friend_id)
      AND (CASE WHEN k.user_id=h.owner_id THEN k.friend_id ELSE k.user_id END)=
          (CASE WHEN f.user_id=u THEN f.friend_id ELSE f.user_id END)
    WHERE f.status='accepted' AND u IN (f.user_id,f.friend_id)
      AND h.owner_id NOT IN (f.user_id,f.friend_id) AND u NOT IN (k.user_id,k.friend_id)))))
$$;
CREATE FUNCTION public.hg_admission_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF NEW.status='approved' AND NEW.user_id IS NOT NULL AND
  (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM 'approved' OR NEW.user_id IS DISTINCT FROM OLD.user_id OR OLD.banned_at IS NOT NULL) THEN
   IF NOT public.hg_admission_ok(NEW.group_id,NEW.id,NEW.user_id) THEN RAISE EXCEPTION 'REFERRAL_OR_MUTUAL_REQUIRED'; END IF;
   IF (SELECT max(review_after) FROM public.hg_member_changes WHERE member_id=NEW.id)>now()
    THEN RAISE EXCEPTION 'REVIEW_HOLD_ACTIVE'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER z_hg_admission BEFORE INSERT OR UPDATE OF status,user_id,banned_at ON public.commander_home_members
 FOR EACH ROW EXECUTE FUNCTION public.hg_admission_guard();

CREATE FUNCTION public.hg_access_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF TG_OP='DELETE' OR (TG_OP='UPDATE' AND (NEW.status,NEW.role,NEW.banned_at) IS DISTINCT FROM (OLD.status,OLD.role,OLD.banned_at)) THEN
  PERFORM realtime.send('{}'::jsonb,'changed','hg-board-'||OLD.group_id::text,false);
 END IF;
 IF TG_OP='DELETE' THEN
  IF EXISTS(SELECT 1 FROM public.commander_home_groups WHERE id=OLD.group_id) THEN
   INSERT INTO public.hg_member_changes(group_id,member_id,state) VALUES(OLD.group_id,OLD.id,'left');
  END IF;
  RETURN OLD;
 END IF;
 IF TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status OR OLD.role IS DISTINCT FROM NEW.role THEN
  INSERT INTO public.hg_member_changes(group_id,member_id,state) VALUES(NEW.group_id,NEW.id,NEW.status||' · '||NEW.role);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER hg_record_access AFTER INSERT OR DELETE OR UPDATE OF status,role,banned_at ON public.commander_home_members
 FOR EACH ROW EXECUTE FUNCTION public.hg_access_change();

CREATE FUNCTION public.hg_filled() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF NEW.max_players>0 AND NEW.status IN ('scheduled','confirmed','in_progress')
   AND (SELECT sum(1+greatest(0,r.bringing_guests)) FROM public.commander_home_rsvps r
      WHERE r.game_id=NEW.id AND r.response='yes' AND r.is_confirmed)>=NEW.max_players THEN
   INSERT INTO public.hg_first_fill(game_id) VALUES(NEW.id) ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER hg_record_fill AFTER UPDATE OF rsvp_yes ON public.commander_home_games FOR EACH ROW EXECUTE FUNCTION public.hg_filled();
REVOKE ALL ON FUNCTION public.hg_admission_ok(uuid,uuid,uuid),public.hg_admission_guard(),public.hg_access_change(),public.hg_filled() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.hg_trust(p_group uuid,p_action text DEFAULT 'read',p_data jsonb DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE
 u uuid:=auth.uid(); host uuid; mine uuid; target uuid:=nullif(p_data->>'member','')::uuid;
 other public.commander_home_members; days_ int:=(p_data->>'days')::int;
 rules public.hg_admissions; people jsonb; log_ jsonb; indicators jsonb;
BEGIN
 IF u IS NULL OR p_action IS NULL OR p_data IS NULL OR octet_length(p_data::text)>512 THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
 IF p_action<>'read' THEN PERFORM 1 FROM public.commander_home_groups WHERE id=p_group AND owner_id=u FOR UPDATE; END IF;
 SELECT h.owner_id,m.id INTO host,mine FROM public.commander_home_groups h
 JOIN public.commander_home_members m ON m.group_id=h.id AND m.user_id=u AND m.status='approved' AND m.banned_at IS NULL
 WHERE h.id=p_group AND h.is_active;
 IF mine IS NULL THEN RAISE EXCEPTION 'MEMBERS_ONLY'; END IF;
 IF p_action='leave' AND u<>host THEN
   DELETE FROM public.commander_home_members WHERE id=mine AND user_id=u AND status='approved' AND banned_at IS NULL;
   IF NOT FOUND THEN RAISE EXCEPTION 'MEMBERSHIP_CHANGED'; END IF;
   RETURN jsonb_build_object('left',true);
 END IF;
 IF u<>host THEN RAISE EXCEPTION 'OWNER_ONLY'; END IF;
 IF p_action='policy' THEN
   IF (p_data->>'referral')::boolean OR (p_data->>'mutual')::boolean THEN
    UPDATE public.commander_home_groups SET requires_approval=true WHERE id=p_group AND requires_approval IS DISTINCT FROM true;
   END IF;
   INSERT INTO public.hg_admissions VALUES(p_group,(p_data->>'referral')::boolean,(p_data->>'mutual')::boolean)
    ON CONFLICT(group_id) DO UPDATE SET referral=excluded.referral,mutual=excluded.mutual;
 ELSIF p_action IN ('block','suspend','restore') THEN
   SELECT * INTO other FROM public.commander_home_members WHERE id=target AND group_id=p_group AND role='member' AND user_id<>u FOR UPDATE;
   IF other.id IS NULL OR EXISTS(SELECT 1 FROM public.commander_home_games WHERE group_id=p_group AND host_id=other.user_id
   AND status IN ('scheduled','confirmed','in_progress')) THEN RAISE EXCEPTION 'INVALID_MEMBER_OR_ACTIVE_HOST'; END IF;
   IF p_action='restore' AND other.status='banned' THEN
    UPDATE public.commander_home_members SET status='approved',banned_at=NULL,banned_by=NULL,ban_reason=NULL WHERE id=target;
   ELSIF p_action IN ('block','suspend') AND other.status IN ('approved','pending') THEN
    UPDATE public.commander_home_members SET status='banned',banned_at=now(),banned_by=u,ban_reason=CASE WHEN p_action='block' THEN 'Blocked By Host' ELSE 'Membership Review' END WHERE id=target;
    IF p_action='suspend' THEN
     IF days_ IS NULL OR days_ NOT IN (1,7,30) THEN RAISE EXCEPTION 'INVALID_REVIEW_PERIOD'; END IF;
     INSERT INTO public.hg_member_changes(group_id,member_id,state,review_after) VALUES(p_group,target,'review',now()+make_interval(days=>days_));
    END IF;
   ELSE RAISE EXCEPTION 'MEMBERSHIP_CHANGED'; END IF;
 ELSIF p_action<>'read' THEN RAISE EXCEPTION 'INVALID_ACTION'; END IF;
 SELECT * INTO rules FROM public.hg_admissions WHERE group_id=p_group;
 SELECT coalesce(jsonb_agg(x),'[]') INTO people FROM (SELECT m.id,public.fn_hg_caller_display_name(m.user_id) person,m.status,
   CASE WHEN m.status<>'approved' THEN public.hg_admission_ok(p_group,m.id,m.user_id) END eligible,
   (SELECT max(review_after) FROM public.hg_member_changes WHERE member_id=m.id AND m.status='banned') review
   FROM public.commander_home_members m WHERE m.group_id=p_group AND m.role='member' AND m.user_id<>u AND m.status IN ('approved','pending','banned')
   ORDER BY m.status DESC,m.id LIMIT 500) x;
 SELECT coalesce(jsonb_agg(x),'[]') INTO log_ FROM (SELECT c.state,c.changed_at,
   CASE WHEN m.user_id IS NOT NULL THEN public.fn_hg_caller_display_name(m.user_id) END person
   FROM public.hg_member_changes c LEFT JOIN public.commander_home_members m ON m.id=c.member_id AND m.group_id=p_group
   WHERE c.group_id=p_group ORDER BY c.id DESC LIMIT 30) x;
 WITH invites AS (
  SELECT DISTINCT e.id,n.user_id,min(l.created_at) sent
  FROM public.hg_alert_log l JOIN public.notifications n ON n.id=l.notification_id
  JOIN public.commander_home_games e ON e.id::text=n.data->>'game_id' AND e.group_id=p_group
  WHERE l.group_id=p_group AND l.created_at>=now()-interval '90 days' AND l.audience IN ('smart','standby','unseated')
  GROUP BY e.id,n.user_id)
 SELECT jsonb_build_object('invitations',count(*),'responses',count(*) FILTER(WHERE EXISTS(
   SELECT 1 FROM public.commander_home_rsvps r WHERE r.game_id=i.id AND r.user_id=i.user_id AND r.responded_at>=i.sent)),
   'minutes',(SELECT round(avg(extract(epoch FROM (f.filled_at-e.created_at))/60)) FROM public.hg_first_fill f
    JOIN public.commander_home_games e ON e.id=f.game_id WHERE e.group_id=p_group AND f.filled_at>=now()-interval '90 days'),
   'never',(SELECT count(*) FROM public.commander_home_members m WHERE m.group_id=p_group AND m.user_id<>u AND m.status='approved'
    AND m.last_attended IS NULL AND coalesce(m.games_attended,0)=0))
 INTO indicators FROM invites i;
 RETURN jsonb_build_object('referral',coalesce(rules.referral,false),'mutual',coalesce(rules.mutual,false),
   'people',people,'history',log_,'indicators',indicators);
END $$;
REVOKE ALL ON FUNCTION public.hg_trust(uuid,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.hg_trust(uuid,text,jsonb) TO authenticated;
DO $post$
BEGIN
 IF has_function_privilege('anon','public.hg_trust(uuid,text,jsonb)','EXECUTE') OR
    has_function_privilege('authenticated','public.hg_admission_ok(uuid,uuid,uuid)','EXECUTE') THEN RAISE EXCEPTION 'admission boundary'; END IF;
END $post$;
COMMIT;
-- BEGIN;
-- DROP TRIGGER hg_record_fill ON public.commander_home_games;
-- DROP TRIGGER z_hg_admission ON public.commander_home_members;
-- DROP TRIGGER hg_record_access ON public.commander_home_members;
-- DROP FUNCTION public.hg_trust(uuid,text,jsonb),public.hg_filled(),public.hg_access_change(),public.hg_admission_guard(),public.hg_admission_ok(uuid,uuid,uuid);
-- COMMIT;
