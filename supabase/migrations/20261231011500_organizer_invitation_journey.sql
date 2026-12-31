-- TIER: 3. Replaces organizer_invite_redeem (20261230194015) with one changed
-- comparison, and adds three read or self-undoing functions. No table changes.
-- @live-proof: to_regprocedure('public.organizer_invite_canary(uuid,uuid)') IS NOT NULL
--
-- Why. (1) An invitation was refused when ANY listing field differed from the day it
-- was issued. The directory refreshes stakes, games and table counts every day, so an
-- unread invitation stopped working by itself. Only a change of who the listing is
-- (name, place, website, type, group) may refuse it. (2) A visitor saw nothing about
-- their venue until after creating an account. The private proof may read its own
-- listing. (3) Nothing proved daily that a claim still completes. The canary runs the
-- real functions on a real listing and always rolls its own work back.
--
-- ROLLBACK: reinstall organizer_invite_redeem from 20261230194015, then
-- BEGIN;
-- DROP FUNCTION public.organizer_invite_canary(uuid,uuid), public.organizer_invite_funnel(date),
--   public.organizer_invite_preview(uuid,text), public.organizer_listing_identity(jsonb);
-- COMMIT;
BEGIN;
SET LOCAL lock_timeout='3s';
DO $pre$ BEGIN
 IF md5(pg_get_functiondef('public.organizer_invite_redeem(uuid,uuid,text,jsonb)'::regprocedure)) IS DISTINCT FROM '6dd6aac802e404fca831941ee3886a66'
 THEN RAISE EXCEPTION 'Installed organizer_invite_redeem is not the body this change was written from'; END IF;
END $pre$;

CREATE FUNCTION public.organizer_listing_identity(p_listing jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT p_listing - ARRAY['address','zip','country','tableCount','game','stakes','frequency']
$$;
REVOKE ALL ON FUNCTION public.organizer_listing_identity(jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.organizer_invite_redeem(p_id uuid,p_user uuid,p_hash text,p_details jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE i public.organizer_invitations; src record; n text:=btrim(p_details->>'name');
 ph text:=btrim(p_details->>'phone'); prior_sub text; receipt jsonb; c public.venue_claims;
 source text:='https://smarter.poker/admin/venue-reports#organizer-invites';
BEGIN
 SELECT * INTO i FROM public.organizer_invitations WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR i.revoked_at IS NOT NULL OR p_user IS NULL OR i.issued_by=p_user
 OR NOT EXISTS(SELECT FROM auth.users u JOIN public.profiles p ON p.id=u.id WHERE u.id=p_user AND p.status='active'
  AND lower(u.email)=i.email AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL
  AND (u.banned_until IS NULL OR u.banned_until<=now()) FOR SHARE OF u)
 THEN RETURN NULL; END IF;
 IF i.accepted_at IS NOT NULL THEN
  IF i.accepted_by<>p_user THEN RETURN NULL; END IF;
  IF p_details IS NOT NULL AND (i.contact_name,i.contact_phone) IS DISTINCT FROM (n,ph)
   THEN RAISE EXCEPTION 'Contact already saved' USING ERRCODE='PT409'; END IF;
 ELSE
  IF i.expires_at<=clock_timestamp() OR i.proof_hash IS DISTINCT FROM p_hash OR p_hash IS NULL THEN RETURN NULL; END IF;
  PERFORM public.pnm_contribution_staff(i.issued_by);
  IF i.kind='venue' THEN
    PERFORM 1 FROM public.poker_venues WHERE id=i.target_id::integer FOR UPDATE;
  ELSIF i.kind='group' THEN
    PERFORM 1 FROM public.commander_home_groups WHERE id=i.target_id::uuid AND owner_id=p_user FOR UPDATE;
    IF NOT FOUND THEN RETURN NULL; END IF;
  ELSIF i.kind='lead' THEN
    PERFORM 1 FROM public.growth_captured_leads WHERE id=i.target_id::uuid FOR UPDATE;
  ELSIF i.kind='social' THEN
    PERFORM 1 FROM public.growth_social_leads WHERE id=i.target_id::uuid FOR UPDATE;
  ELSE
    PERFORM 1 FROM public.pnm_game_imports WHERE id=i.target_id::uuid FOR UPDATE;
  END IF;
  SELECT * INTO src FROM public.organizer_invite_targets(i.kind,i.target_id,'',0);
  IF NOT FOUND OR src.blocked IS NOT NULL OR public.organizer_listing_identity(i.listing) IS DISTINCT FROM public.organizer_listing_identity(src.listing)
   OR (i.kind IN ('lead','group') AND src.contact IS NOT NULL AND src.contact<>i.email)
  THEN RAISE EXCEPTION 'Listing changed' USING ERRCODE='PT409'; END IF;
  IF p_details IS NOT NULL THEN
   IF (p_details->'confirmed') IS DISTINCT FROM 'true'::jsonb OR n IS NULL OR length(n) NOT BETWEEN 2 AND 120
    OR n ~ '[[:cntrl:]]' OR ph IS NULL OR ph !~ '^[+]?[0-9 ().-]{7,40}$' OR length(ph)>40
    OR length(regexp_replace(ph,'[^0-9]','','g')) NOT BETWEEN 7 AND 15
   THEN RAISE EXCEPTION 'Invalid contact' USING ERRCODE='22023'; END IF;
   IF i.kind='venue' THEN
    -- Reuse both authoritative state transitions, their immutable audit,
    -- manager grant and Commander/social postconditions. The session subject
    -- comes from the verified bearer, never from organizer input.
    prior_sub:=current_setting('request.jwt.claim.sub',true);
    PERFORM set_config('request.jwt.claim.sub',p_user::text,true);
    receipt:=public.pnm_submit_venue_claim(gen_random_uuid(),i.target_id::integer,
      jsonb_build_object('role','owner','contact_name',n,'contact_phone',ph,'contact_email',i.email,
       'source_url',source,'notes','Organizer invitation '||i.id));
    PERFORM set_config('request.jwt.claim.sub',coalesce(prior_sub,''),true);
    SELECT * INTO STRICT c FROM public.venue_claims WHERE id=(receipt#>>'{claim,id}')::uuid
      AND user_id=p_user AND claimant_title='owner' AND status='under_review' AND claimant_notes='Organizer invitation '||i.id FOR UPDATE;
    PERFORM public.pnm_review_venue_claim(gen_random_uuid(),i.issued_by,c.id,jsonb_build_object(
      'expected_updated_at',c.updated_at,'action','approve','source_url',source,'reason','Preapproved: '||i.evidence));
   ELSIF i.kind='lead' THEN
    UPDATE public.growth_captured_leads SET converted_user_id=p_user,converted_at=now()
      WHERE id=i.target_id::uuid AND converted_user_id IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'Already converted' USING ERRCODE='PT409'; END IF;
   ELSIF i.kind='import' THEN
    INSERT INTO public.pnm_game_requests(listing_id,reporter_id,action,reason)
      VALUES(i.target_id::uuid,p_user,'claim','Organizer invitation '||i.id||'. Confirm managed Home Group before linking.');
   END IF;
   UPDATE public.organizer_invitations SET accepted_at=now(),accepted_by=p_user,contact_name=n,
     contact_phone=ph,proof_hash=NULL,claim_id=c.id WHERE id=i.id RETURNING * INTO i;
  END IF;
 END IF;
 RETURN jsonb_build_object('id',i.id,'status',CASE WHEN i.accepted_at IS NULL THEN 'pending' ELSE 'accepted' END,
   'kind',i.kind,'expiresAt',i.expires_at,'email',i.email,'listing',i.listing);
END $$;
REVOKE ALL ON FUNCTION public.organizer_invite_redeem(uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.organizer_invite_redeem(uuid,uuid,text,jsonb) TO service_role;

-- The proof is 256 random bits sent only to the invited mailbox, so whoever holds it
-- may see the listing and the address it was sent to. It grants nothing else.
CREATE FUNCTION public.organizer_invite_preview(p_id uuid,p_hash text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('id',i.id,'kind',i.kind,'status','pending','email',i.email,
  'expiresAt',i.expires_at,'listing',i.listing)
 FROM public.organizer_invitations i WHERE i.id=p_id AND p_hash IS NOT NULL AND i.proof_hash=p_hash
  AND i.revoked_at IS NULL AND i.accepted_at IS NULL AND i.expires_at>now()
$$;
REVOKE ALL ON FUNCTION public.organizer_invite_preview(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.organizer_invite_preview(uuid,text) TO service_role;

-- Counts only: no name, address or listing leaves this function. A game is played
-- when it was finished and, for a home game, somebody was checked in.
CREATE FUNCTION public.organizer_invite_funnel(p_day date) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH w AS (SELECT p_day::timestamp AT TIME ZONE 'America/Chicago' lo,(p_day+1)::timestamp AT TIME ZONE 'America/Chicago' hi),
 v AS (SELECT i.issued_at,i.accepted_at,i.completed_at,i.accepted_by,
   coalesce(i.completed_venue_id,CASE WHEN i.kind='venue' THEN i.target_id::integer END) venue
   FROM public.organizer_invitations i),
 g AS (SELECT v.*, f.scheduled, f.played FROM v LEFT JOIN LATERAL (
   SELECT min(x.made) scheduled, min(x.done) played FROM (
    SELECT t.created_at made, CASE WHEN t.status='completed' THEN coalesce(t.ended_at,t.scheduled_start) END done
     FROM public.commander_tournaments t WHERE t.venue_id=v.venue AND t.created_at>=v.accepted_at
    UNION ALL
    SELECT c.created_at, CASE WHEN c.status='closed' THEN c.started_at END
     FROM public.commander_games c WHERE c.venue_id=v.venue AND c.created_at>=v.accepted_at
    UNION ALL
    SELECT h.created_at, CASE WHEN h.status='completed' AND EXISTS(SELECT FROM public.commander_home_rsvps r
      WHERE r.game_id=h.id AND r.checked_in_at IS NOT NULL) THEN h.updated_at END
     FROM public.commander_home_games h JOIN public.commander_home_groups o ON o.id=h.group_id
     WHERE o.owner_id=v.accepted_by AND h.created_at>=v.accepted_at) x) f ON v.accepted_at IS NOT NULL)
 SELECT jsonb_build_object('day',p_day,
  'invited',count(*) FILTER(WHERE issued_at>=w.lo AND issued_at<w.hi),'invitedTotal',count(issued_at),
  'claimed',count(*) FILTER(WHERE accepted_at>=w.lo AND accepted_at<w.hi),'claimedTotal',count(accepted_at),
  'setUp',count(*) FILTER(WHERE completed_at>=w.lo AND completed_at<w.hi),'setUpTotal',count(completed_at),
  'scheduled',count(*) FILTER(WHERE scheduled>=w.lo AND scheduled<w.hi),'scheduledTotal',count(scheduled),
  'played',count(*) FILTER(WHERE played>=w.lo AND played<w.hi),'playedTotal',count(played))
 FROM w LEFT JOIN g ON true GROUP BY w.lo,w.hi
$$;
REVOKE ALL ON FUNCTION public.organizer_invite_funnel(date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.organizer_invite_funnel(date) TO service_role;

-- Issues, previews, accepts and opens setup for one real unclaimed listing, then raises
-- PTCAN so the inner block undoes every row it wrote. It answers which step failed.
CREATE FUNCTION public.organizer_invite_canary(p_actor uuid,p_user uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='2s' AS $$
DECLARE step text:='fixture'; mail text; venue text; c record; r jsonb; inv uuid;
 proof text:=encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex');
BEGIN
 PERFORM public.pnm_contribution_staff(p_actor);
 SELECT lower(email) INTO mail FROM auth.users WHERE id=p_user;
 IF mail IS NULL OR mail NOT LIKE '%@probe.smarter.poker' THEN RAISE EXCEPTION 'Probe account required' USING ERRCODE='22023'; END IF;
 FOR c IN SELECT v.id::text k FROM public.poker_venues v WHERE v.is_active AND v.claimed_by IS NULL
   AND v.venue_type IN ('poker_room','poker_club','charity') AND NOT EXISTS(SELECT FROM public.organizer_invitations i
    WHERE i.kind='venue' AND i.target_id=v.id::text) ORDER BY v.id DESC LIMIT 25 LOOP
  IF EXISTS(SELECT FROM public.organizer_invite_targets('venue',c.k,'',0) t WHERE t.blocked IS NULL) THEN venue:=c.k; EXIT; END IF;
 END LOOP;
 IF venue IS NULL THEN RETURN jsonb_build_object('ok',false,'step','listing','error','No unclaimed listing to test'); END IF;
 BEGIN
  step:='issue';
  r:=public.organizer_invite_staff(p_actor,jsonb_build_object('action','issue','kind','venue','id',venue,'email',mail,
   'verified',true,'evidence','Daily claim check, always rolled back','hash',proof,'requestId',gen_random_uuid()));
  inv:=(r->>'id')::uuid;
  step:='preview';
  IF public.organizer_invite_preview(inv,proof)->>'email' IS DISTINCT FROM mail
   OR public.organizer_invite_preview(inv,repeat('0',64)) IS NOT NULL THEN RAISE EXCEPTION 'Preview mismatch'; END IF;
  step:='accept';
  r:=public.organizer_invite_redeem(inv,p_user,proof,'{"name":"Daily Claim Check","phone":"+15550100000","confirmed":true}');
  IF r->>'status' IS DISTINCT FROM 'accepted' THEN RAISE EXCEPTION 'Not accepted'; END IF;
  step:='ownership';
  IF NOT EXISTS(SELECT FROM public.poker_venues WHERE id=venue::integer AND claimed_by=p_user AND is_claimed)
   OR NOT EXISTS(SELECT FROM public.venue_managers WHERE venue_id=venue::integer AND user_id=p_user AND role='owner' AND is_active)
   THEN RAISE EXCEPTION 'Ownership not granted'; END IF;
  step:='setup';
  IF public.organizer_invite_begin(inv,p_user) IS NULL THEN RAISE EXCEPTION 'Setup not opened'; END IF;
  RAISE EXCEPTION 'undo' USING ERRCODE='PTCAN';
 EXCEPTION
  WHEN SQLSTATE 'PTCAN' THEN NULL;
  WHEN OTHERS THEN RETURN jsonb_build_object('ok',false,'step',step,'error',left(SQLERRM,200));
 END;
 IF EXISTS(SELECT FROM public.organizer_invitations WHERE id=inv)
  OR EXISTS(SELECT FROM public.poker_venues WHERE id=venue::integer AND claimed_by=p_user)
  THEN RAISE EXCEPTION 'Claim check left a record behind'; END IF;
 RETURN jsonb_build_object('ok',true);
END $$;
REVOKE ALL ON FUNCTION public.organizer_invite_canary(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.organizer_invite_canary(uuid,uuid) TO service_role;

DO $check$
BEGIN
 IF has_function_privilege('anon','public.organizer_invite_preview(uuid,text)','EXECUTE')
 OR has_function_privilege('authenticated','public.organizer_invite_funnel(date)','EXECUTE')
 OR has_function_privilege('authenticated','public.organizer_invite_canary(uuid,uuid)','EXECUTE')
 OR has_function_privilege('authenticated','public.organizer_invite_redeem(uuid,uuid,text,jsonb)','EXECUTE')
 OR has_function_privilege('service_role','public.organizer_listing_identity(jsonb)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.organizer_invite_preview(uuid,text)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.organizer_invite_redeem(uuid,uuid,text,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'Organizer invitation access mismatch'; END IF;
END $check$;
COMMIT;
