-- TIER: 3. Extend the existing admission producer, leaving Messenger generation
-- and assignment behavior unchanged. Install after the delivery signals.
BEGIN;
DO $pre$
BEGIN
 IF md5(pg_get_functiondef('public.fn_capture_club_messenger_admission()'::regprocedure))
    IS DISTINCT FROM '6e3697aa7bea440078a31f2a372a8639' OR NOT EXISTS (
    SELECT FROM pg_trigger WHERE tgname='club_join_confirm' AND tgenabled='O') THEN
   RAISE EXCEPTION 'admission capture or dependencies changed';
 END IF;
END $pre$;
CREATE OR REPLACE FUNCTION public.fn_capture_club_messenger_admission()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE prior uuid; v_active boolean; v_previous boolean:=false; v_assignment_changed boolean:=false;
BEGIN
 v_active:=NEW.is_active=true AND NEW.status IN ('active','approved') AND NEW.membership_lifecycle_status='active';
 IF TG_OP='UPDATE' THEN
  v_previous:=OLD.is_active=true AND OLD.status IN ('active','approved') AND OLD.membership_lifecycle_status='active';
  v_assignment_changed:=NEW.agent_id IS DISTINCT FROM OLD.agent_id;
 END IF;
 IF v_active AND (NOT v_previous OR v_assignment_changed) THEN
  INSERT INTO public.club_messenger_admissions AS current_admission(club_id,user_id,active) VALUES(NEW.club_id,NEW.user_id,true)
  ON CONFLICT(club_id,user_id) DO UPDATE SET generation=EXCLUDED.generation,
   owner_generation=CASE WHEN v_previous
     THEN coalesce(current_admission.owner_generation,current_admission.generation)
     ELSE EXCLUDED.generation END,
   active=true,transaction_id=txid_current(),started_at=now();
 ELSIF NOT v_active THEN
  UPDATE public.club_messenger_admissions SET active=false WHERE club_id=NEW.club_id AND user_id=NEW.user_id;
 END IF;
  -- Suspensions/reactivation and edits to joined_at do not constitute a new join.
  IF TG_OP='INSERT' OR NEW.membership_lifecycle_status='departed' OR NEW.departed_at IS NOT NULL
     OR NEW.status IN ('left','removed','kicked') THEN
    UPDATE public.club_join_admissions SET closed_at=clock_timestamp()
      WHERE club_id=NEW.club_id AND member_user_id=NEW.user_id AND closed_at IS NULL RETURNING admission_id INTO prior;
    UPDATE public.notifications n SET data=n.data||jsonb_build_object('join_closed',true,'join_detail_version',clock_timestamp())
      FROM public.club_join_deliveries j
      WHERE j.club_id=NEW.club_id AND j.member_user_id=NEW.user_id
        AND j.admission_id=COALESCE(prior,'00000000-0000-0000-0000-000000000000')
        AND n.id=j.notification_id AND n.user_id=j.recipient_user_id;

  END IF;
  IF NEW.status IN ('active','approved','automatic') AND NEW.is_active IS NOT FALSE
     AND COALESCE(NEW.membership_lifecycle_status::text,'active')='active' AND NEW.role<>'owner' AND NEW.departed_at IS NULL
     AND (TG_OP='INSERT' OR OLD.status IN ('pending','left','removed','kicked') OR OLD.departed_at IS NOT NULL OR OLD.membership_lifecycle_status='departed') THEN
    INSERT INTO public.club_join_admissions(club_id,member_user_id)
      VALUES(NEW.club_id,NEW.user_id) ON CONFLICT DO NOTHING;
    IF TG_OP='UPDATE' AND OLD.status='pending' THEN
      PERFORM smarter_private.club_join_admins(NEW.club_id,NEW.user_id);
    END IF;
  END IF;
 RETURN NEW;
END $function$;
DO $post$
BEGIN
 IF position('club_join_admissions' in pg_get_functiondef('public.fn_capture_club_messenger_admission()'::regprocedure))=0
 OR NOT EXISTS (SELECT FROM pg_trigger WHERE tgfoid='public.fn_capture_club_messenger_admission()'::regprocedure AND tgenabled='O')
 THEN RAISE EXCEPTION 'admission owner not active'; END IF;
END $post$;
COMMIT;
-- ROLLBACK: restore the exact preceding owner body as a new migration.
-- CREATE OR REPLACE FUNCTION public.fn_capture_club_messenger_admission()
--  RETURNS trigger
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'extensions'
-- AS $function$
-- DECLARE v_active boolean; v_previous boolean:=false; v_assignment_changed boolean:=false;
-- BEGIN
--  v_active:=NEW.is_active=true AND NEW.status IN ('active','approved') AND NEW.membership_lifecycle_status='active';
--  IF TG_OP='UPDATE' THEN
--   v_previous:=OLD.is_active=true AND OLD.status IN ('active','approved') AND OLD.membership_lifecycle_status='active';
--   v_assignment_changed:=NEW.agent_id IS DISTINCT FROM OLD.agent_id;
--  END IF;
--  IF v_active AND (NOT v_previous OR v_assignment_changed) THEN
--   INSERT INTO public.club_messenger_admissions AS current_admission(club_id,user_id,active) VALUES(NEW.club_id,NEW.user_id,true)
--   ON CONFLICT(club_id,user_id) DO UPDATE SET generation=EXCLUDED.generation,
--    owner_generation=CASE WHEN v_previous
--      THEN coalesce(current_admission.owner_generation,current_admission.generation)
--      ELSE EXCLUDED.generation END,
--    active=true,transaction_id=txid_current(),started_at=now();
--  ELSIF NOT v_active THEN
--   UPDATE public.club_messenger_admissions SET active=false WHERE club_id=NEW.club_id AND user_id=NEW.user_id;
--  END IF;
--  RETURN NEW;
-- END $function$;
