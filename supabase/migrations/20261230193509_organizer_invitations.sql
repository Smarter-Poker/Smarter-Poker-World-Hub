-- TIER: 3. Existing owners keep their rights. No account, password, message
-- or marketing consent is created by collecting a lead or issuing a link.
-- @live-proof: to_regclass('public.organizer_invitations') IS NOT NULL
-- ROLLBACK: contain new grants and preserve issued/accepted evidence.
-- BEGIN;
-- REVOKE EXECUTE ON FUNCTION public.organizer_invite_staff(uuid,jsonb), public.organizer_invite_redeem(uuid,uuid,text,jsonb), public.organizer_invite_begin(uuid,uuid) FROM service_role;
-- COMMIT;
BEGIN;
SET LOCAL lock_timeout='3s';
CREATE TABLE public.organizer_invitations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request_id uuid UNIQUE NOT NULL,
 kind text NOT NULL CHECK(kind IN ('venue','group','import','lead','social')),
 target_id text NOT NULL, email text NOT NULL CHECK(email=lower(btrim(email))),
 proof_hash text UNIQUE CHECK(proof_hash ~ '^[0-9a-f]{64}$'),
 issued_by uuid NOT NULL, evidence text NOT NULL CHECK(length(evidence) BETWEEN 10 AND 500),
 issued_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL DEFAULT now()+interval '7 days',
 revoked_at timestamptz, revoked_by uuid, accepted_at timestamptz, accepted_by uuid,
 contact_name text, contact_phone text, listing jsonb NOT NULL, claim_id uuid,
 started_at timestamptz, completed_venue_id integer, completed_at timestamptz,
 CHECK (accepted_by IS DISTINCT FROM issued_by),
 CHECK ((accepted_at IS NULL)=(accepted_by IS NULL)),
 CHECK ((revoked_at IS NULL)=(revoked_by IS NULL)),
 CHECK (revoked_at IS NULL OR accepted_at IS NULL),
 CHECK ((proof_hash IS NOT NULL)=(revoked_at IS NULL AND accepted_at IS NULL)),
 CHECK (started_at IS NULL OR accepted_at IS NOT NULL),
 CHECK ((completed_at IS NULL)=(completed_venue_id IS NULL)),
 CHECK (completed_at IS NULL OR started_at IS NOT NULL)
);
CREATE UNIQUE INDEX organizer_invite_active ON public.organizer_invitations(kind,target_id) WHERE revoked_at IS NULL;
CREATE INDEX organizer_invite_history ON public.organizer_invitations(kind,target_id,issued_at DESC);
ALTER TABLE public.organizer_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.organizer_invitations FROM PUBLIC,anon,authenticated,service_role;
-- RPCs are the only data path. No browser or service client has direct access.
CREATE POLICY organizer_private ON public.organizer_invitations FOR ALL TO service_role USING (false) WITH CHECK (false);

-- Project the directory at read time so new records and corrections need no backfill.
-- No scraped personal names, addresses of homes, source posts, or contact lists.
CREATE FUNCTION public.organizer_invite_targets(p_kind text,p_id text,p_query text,p_page integer)
RETURNS TABLE(target text,listing jsonb,contact text,blocked text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH candidates AS (
 SELECT v.id::text k, v.name label, v.city, v.state, v.email mail,
 jsonb_build_object('name',v.name,'city',v.city,'state',v.state,'country',v.country,
 'address',v.address,'zip',v.zip,'website',v.website,'type',v.venue_type,'tableCount',v.poker_tables,
 'game',array_to_string(v.games_offered,', '),'stakes',array_to_string(v.stakes_cash,', ')) info,
 CASE WHEN v.is_active IS NOT TRUE OR v.is_suppressed OR v.canonical_venue_id IS NOT NULL OR v.retired_at IS NOT NULL
 OR v.is_sandbox OR v.home_group_id IS NOT NULL OR v.venue_type NOT IN ('casino','charity','poker_room','poker_club')
 OR v.venue_type IS NULL THEN 'Use An Active Canonical Poker Venue Or Its Home Group'
 WHEN v.is_claimed OR v.claimed_by IS NOT NULL OR v.commander_enabled OR v.commander_activated_at IS NOT NULL
 OR EXISTS(SELECT 1 FROM public.commander_staff WHERE venue_id=v.id)
 OR EXISTS(SELECT 1 FROM public.commander_subscriptions WHERE venue_id=v.id)
 OR EXISTS(SELECT 1 FROM public.venue_managers WHERE venue_id=v.id AND is_active)
 OR EXISTS(SELECT 1 FROM public.venue_claims WHERE venue_id=v.id AND status IN ('pending','under_review','approved'))
 OR EXISTS(SELECT 1 FROM public.social_pages WHERE linked_entity_type='venue' AND linked_entity_id=v.id::text AND owner_id IS NOT NULL)
 THEN 'Already Managed Or Under Review' END reason
 FROM public.poker_venues v WHERE p_kind='venue' AND (p_id IS NULL OR v.id::text=p_id)
 UNION ALL
 SELECT g.id::text,g.name,g.city,g.state,u.email::text,
 jsonb_build_object('name',g.name,'city',g.city,'state',g.state,'game',g.default_game_type,
 'stakes',g.default_stakes,'frequency',g.frequency,'groupId',g.id,'type','home_game'),
 CASE WHEN NOT coalesce(g.is_active,false) OR g.owner_id IS NULL OR u.email IS NULL THEN 'Existing Active Owner Required'
 WHEN EXISTS(SELECT 1 FROM public.poker_venues v WHERE v.home_group_id=g.id AND (v.claimed_by IS DISTINCT FROM g.owner_id OR v.is_suppressed OR v.is_active IS NOT TRUE OR v.canonical_venue_id IS NOT NULL))
 THEN 'Review Existing Group Link' END
 FROM public.commander_home_groups g LEFT JOIN auth.users u ON u.id=g.owner_id
 WHERE p_kind='group' AND (p_id IS NULL OR g.id::text=p_id)
 UNION ALL
 SELECT i.id::text,i.name,i.city,i.state,NULL,
 jsonb_build_object('name',i.name,'city',i.city,'state',i.state,'country',i.country,
 'game',i.game_type,'stakes',i.stakes,'frequency',i.frequency,'type','home_game'),
 CASE WHEN i.status<>'published' OR i.expires_at<=now() OR NOT s.enabled THEN 'Only Published Current Imports' END
 FROM public.pnm_game_imports i JOIN public.pnm_game_sources s ON s.id=i.source_id
 WHERE p_kind='import' AND (p_id IS NULL OR i.id::text=p_id)
 UNION ALL
 SELECT l.id::text,coalesce(nullif(l.organization_name,''),l.vertical),l.city,l.state,l.email,
 jsonb_build_object('name',l.organization_name,'city',l.city,'state',l.state,'zip',l.postal_code,
 'game',l.preferred_game,'tableCount',l.table_count,'type',l.vertical),
 CASE WHEN l.converted_user_id IS NOT NULL OR l.roster_quarantined_at IS NOT NULL OR l.triage_status IN ('suppressed','rejected','spam','dismissed')
 OR l.vertical IN ('online_players','casino_vendors','creators') THEN 'Converted, Restricted Or Not An Organizer' END
 FROM public.growth_captured_leads l WHERE p_kind='lead' AND (p_id IS NULL OR l.id::text=p_id)
 UNION ALL
 SELECT l.id::text,coalesce(l.matched_venue_name,l.author_handle,l.vertical),l.city,l.state,l.extracted_email,
 jsonb_build_object('name',l.matched_venue_name,'city',l.city,'state',l.state,'type',l.vertical),
 CASE WHEN l.status IS NULL OR l.status NOT IN ('found','reviewed','messaged','replied','qualified','approved','contacted') OR l.captured_lead_id IS NOT NULL
 OR l.vertical IN ('online_players','casino_vendors','creators') THEN 'Converted, Restricted Or Not An Organizer'
 WHEN nullif(l.matched_venue_slug,'') IS NOT NULL THEN 'Use The Matching Venue Instead' END
 FROM public.growth_social_leads l WHERE p_kind='social' AND (p_id IS NULL OR l.id::text=p_id)
 )
 SELECT k,jsonb_strip_nulls(info),nullif(lower(btrim(mail)),''),reason FROM candidates
 WHERE p_query='' OR k=p_query OR strpos(lower(concat_ws(' ',label,city,state)),lower(p_query))>0
 ORDER BY (k=p_query) DESC,label,k LIMIT 21 OFFSET p_page*20
$$;
REVOKE ALL ON FUNCTION public.organizer_invite_targets(text,text,text,integer) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.organizer_invite_staff(p_actor uuid,p_input jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE k text:=p_input->>'kind'; t text:=p_input->>'id'; op text:=p_input->>'action';
 mail text:=lower(btrim(p_input->>'email')); q text:=coalesce(p_input->>'q','');
 page integer:=coalesce((p_input->>'page')::integer,0); proof text:=p_input->>'hash';
 ev text:=btrim(p_input->>'evidence'); request uuid:=(p_input->>'requestId')::uuid;
 inv public.organizer_invitations; src record; result jsonb;
BEGIN
 PERFORM public.pnm_contribution_staff(p_actor);
 IF op='revoke' THEN
  UPDATE public.organizer_invitations SET revoked_at=now(), revoked_by=p_actor,proof_hash=NULL
    WHERE id=t::uuid AND accepted_at IS NULL AND revoked_at IS NULL;
  IF NOT FOUND AND NOT EXISTS(SELECT FROM public.organizer_invitations WHERE id=t::uuid AND revoked_at IS NOT NULL)
   THEN RAISE EXCEPTION 'Already accepted or missing' USING ERRCODE='PT409'; END IF;
  RETURN jsonb_build_object('id',t);
 END IF;
 IF k IS NULL OR k NOT IN ('venue','group','import','lead','social') OR page NOT BETWEEN 0 AND 10000 OR length(q)>100
 THEN RAISE EXCEPTION 'Invalid selection' USING ERRCODE='22023'; END IF;
 IF op='list' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',s.target,'name',coalesce(nullif(s.listing->>'name',''),s.contact,
     CASE WHEN k='social' THEN (SELECT author_handle FROM public.growth_social_leads WHERE id=s.target::uuid) END,'Organizer'),
     'city',s.listing->>'city','state',s.listing->>'state','email',s.contact,'blocked',s.blocked,
     'invitation',CASE WHEN i.id IS NOT NULL THEN jsonb_build_object('id',i.id,'email',i.email,'expiresAt',i.expires_at,
     'status',CASE WHEN i.accepted_at IS NOT NULL THEN 'accepted' WHEN i.revoked_at IS NOT NULL THEN 'revoked'
     WHEN i.expires_at<=now() THEN 'expired' ELSE 'pending' END) END) ORDER BY s.ord),'[]') INTO result
  FROM public.organizer_invite_targets(k,NULL,q,page) WITH ORDINALITY s(target,listing,contact,blocked,ord)
  LEFT JOIN LATERAL (SELECT * FROM public.organizer_invitations WHERE kind=k AND target_id=s.target
    ORDER BY issued_at DESC,id LIMIT 1) i ON true;
  RETURN jsonb_build_object('rows',result-20,'hasMore',jsonb_array_length(result)>20);
 END IF;
 IF op IS DISTINCT FROM 'issue' OR t IS NULL OR request IS NULL OR proof IS NULL OR proof !~ '^[a-f0-9]{64}$'
 OR mail IS NULL OR length(mail)>254 OR mail !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
 OR ev IS NULL OR length(ev) NOT BETWEEN 10 AND 500 OR (p_input->'verified') IS DISTINCT FROM 'true'::jsonb
 THEN RAISE EXCEPTION 'Invalid issue request' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('organizer:'||k||':'||t,0));
 SELECT * INTO inv FROM public.organizer_invitations WHERE request_id=request FOR UPDATE;
 IF FOUND THEN
  IF (inv.kind,inv.target_id,inv.email,inv.issued_by,inv.evidence,inv.proof_hash) IS DISTINCT FROM (k,t,mail,p_actor,ev,proof)
   OR inv.expires_at<=now() THEN RAISE EXCEPTION 'Request unavailable' USING ERRCODE='PT409'; END IF;
 ELSE
  SELECT * INTO src FROM public.organizer_invite_targets(k,t,'',0);
  IF NOT FOUND OR src.blocked IS NOT NULL OR (k IN ('lead','group') AND src.contact IS NOT NULL AND src.contact<>mail)
   OR EXISTS(SELECT FROM auth.users WHERE id=p_actor AND lower(email)=mail)
  THEN RAISE EXCEPTION 'Ineligible recipient or listing' USING ERRCODE='PT409'; END IF;
  UPDATE public.organizer_invitations SET revoked_at=now(),revoked_by=p_actor,proof_hash=NULL
   WHERE kind=k AND target_id=t AND expires_at<=now() AND revoked_at IS NULL AND accepted_at IS NULL;
  INSERT INTO public.organizer_invitations(request_id,kind,target_id,email,proof_hash,issued_by,evidence,listing)
    VALUES(request,k,t,mail,proof,p_actor,ev,src.listing) RETURNING * INTO inv;
 END IF;
 RETURN jsonb_build_object('id',inv.id,'expiresAt',inv.expires_at);
END $$;
REVOKE ALL ON FUNCTION public.organizer_invite_staff(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.organizer_invite_staff(uuid,jsonb) TO service_role;

-- Possession of a Hub account alone does not prove mailbox control: signup
-- can auto-confirm. The independent, private 256-bit invitation is also required.
CREATE FUNCTION public.organizer_invite_redeem(p_id uuid,p_user uuid,p_hash text,p_details jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE i public.organizer_invitations; src record; n text:=btrim(p_details->>'name');
 ph text:=btrim(p_details->>'phone'); prior_sub text; receipt jsonb; c public.venue_claims;
 source text:='https://smarter.poker/admin/venue-reports#organizer-invites';
BEGIN
 SELECT * INTO i FROM public.organizer_invitations WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR i.revoked_at IS NOT NULL OR p_user IS NULL OR i.issued_by=p_user
 OR NOT EXISTS(SELECT FROM auth.users u JOIN public.profiles p ON p.id=u.id WHERE u.id=p_user AND p.status='active'
  AND lower(u.email)=i.email AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL
  AND (u.banned_until IS NULL OR u.banned_until<=now()) FOR SHARE OF u,p)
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
  IF NOT FOUND OR src.blocked IS NOT NULL OR i.listing IS DISTINCT FROM src.listing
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

-- Commander retains its own terms, registration, subscription and staff workflows.
-- A recoverable receipt prevents a second setup after an uncertain network outcome.
CREATE FUNCTION public.organizer_invite_setup(p_id uuid,p_user uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE i public.organizer_invitations; v integer; done integer; typ text;
BEGIN
 SELECT * INTO i FROM public.organizer_invitations WHERE id=p_id AND accepted_by=p_user AND revoked_at IS NULL FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT FROM auth.users u JOIN public.profiles p ON p.id=u.id WHERE u.id=p_user
   AND p.status='active' AND lower(u.email)=i.email AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL
   AND (u.banned_until IS NULL OR u.banned_until<=now())) THEN RETURN NULL; END IF;
 IF i.kind='venue' THEN
  v:=i.target_id::integer;
  IF NOT EXISTS(SELECT FROM public.venue_claims c JOIN public.venue_managers m ON m.approved_via=c.id
     WHERE c.id=i.claim_id AND c.venue_id=v AND c.user_id=p_user AND c.status='approved'
     AND m.is_active AND m.role='owner' AND m.user_id=p_user AND m.venue_id=v) THEN RETURN NULL; END IF;
 ELSIF i.kind='group' THEN
  IF NOT EXISTS(SELECT FROM public.commander_home_groups WHERE id=i.target_id::uuid AND owner_id=p_user AND is_active) THEN RETURN NULL; END IF;
  v:=(SELECT id FROM public.poker_venues WHERE home_group_id::text=i.target_id);
 ELSIF i.kind='import' THEN
  IF NOT EXISTS(SELECT FROM public.pnm_game_imports a JOIN public.pnm_game_sources s ON a.source_id=s.id
      WHERE a.id=i.target_id::uuid AND s.enabled AND a.status='published' AND a.expires_at>now()) THEN RETURN NULL; END IF;
 ELSIF i.kind='lead' THEN
  IF NOT EXISTS(SELECT FROM public.growth_captured_leads WHERE id=i.target_id::uuid AND converted_user_id=p_user
    AND roster_quarantined_at IS NULL AND coalesce(triage_status,'') NOT IN ('suppressed','rejected','spam','dismissed')) THEN RETURN NULL; END IF;
 ELSE
  IF NOT EXISTS(SELECT FROM public.organizer_invite_targets(i.kind,i.target_id,'',0) WHERE blocked IS NULL) THEN RETURN NULL; END IF;
 END IF;
 IF v IS NOT NULL AND (NOT EXISTS(SELECT FROM public.poker_venues WHERE id=v AND claimed_by=p_user AND is_claimed
    AND is_active AND (NOT coalesce(is_suppressed,false) OR (i.kind='group' AND venue_type='home_game' AND home_group_id::text=i.target_id))
    AND canonical_venue_id IS NULL AND retired_at IS NULL)
    OR EXISTS(SELECT FROM public.commander_subscriptions WHERE venue_id=v AND owner_id IS DISTINCT FROM p_user)
    OR EXISTS(SELECT FROM public.commander_staff WHERE venue_id=v AND role='owner'
      AND (user_id IS DISTINCT FROM p_user OR linked_user_id IS DISTINCT FROM p_user))) THEN RETURN NULL; END IF;
 IF i.started_at IS NOT NULL OR v IS NOT NULL THEN
   done:=(SELECT s.venue_id FROM public.commander_subscriptions s JOIN public.poker_venues pv ON pv.id=s.venue_id
     WHERE s.owner_id=p_user AND pv.claimed_by=p_user AND pv.is_active AND pv.canonical_venue_id IS NULL
     AND (NOT coalesce(pv.is_suppressed,false) OR (pv.venue_type='home_game' AND (i.listing->>'type') IN ('home_game','home_games')))
     AND pv.retired_at IS NULL
     AND (s.venue_id=v OR (v IS NULL AND s.features->>'organizer_invite_id'=i.id::text))
     AND EXISTS(SELECT FROM public.commander_staff st WHERE st.venue_id=s.venue_id AND st.user_id=p_user
       AND st.linked_user_id=p_user AND st.is_active AND st.role='owner'));
   IF i.completed_at IS NOT NULL AND done IS DISTINCT FROM i.completed_venue_id THEN RETURN NULL; END IF;
   IF done IS NOT NULL AND i.completed_at IS NULL THEN
    UPDATE public.organizer_invitations SET completed_venue_id=done,completed_at=now(),started_at=coalesce(started_at,now()) WHERE id=i.id;
   END IF;
 END IF;
 typ:=i.listing->>'type';
 RETURN jsonb_build_object('id',i.id,'kind',i.kind,'email',i.email,'name',i.contact_name,'phone',i.contact_phone,
  'listing',i.listing,'venueId',v,'started',i.started_at IS NOT NULL OR done IS NOT NULL,'completedVenueId',done,
  'tier',CASE WHEN typ IN ('charity','charities') THEN 'charity' WHEN typ IN ('home_game','home_games') THEN 'home_game' ELSE 'club' END);
END $$;
CREATE FUNCTION public.organizer_invite_begin(p_id uuid,p_user uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r jsonb;
BEGIN
 r:=public.organizer_invite_setup(p_id,p_user);
 IF r IS NULL OR (r->>'started')::boolean THEN RETURN NULL; END IF;
 UPDATE public.organizer_invitations SET started_at=now() WHERE id=p_id AND accepted_by=p_user AND started_at IS NULL;
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN r;
END $$;
CREATE FUNCTION public.organizer_invite_finish(p_id uuid,p_user uuid,p_venue integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r jsonb;
BEGIN
 r:=public.organizer_invite_setup(p_id,p_user);
 IF r IS NULL OR NOT (r->>'started')::boolean THEN RETURN false; END IF;
 IF p_venue IS NULL THEN
   UPDATE public.organizer_invitations SET started_at=NULL WHERE id=p_id AND accepted_by=p_user AND completed_at IS NULL;
   RETURN FOUND;
 END IF;
 RETURN coalesce((r->>'completedVenueId')::integer=p_venue,false);
END $$;
REVOKE ALL ON FUNCTION public.organizer_invite_setup(uuid,uuid),public.organizer_invite_begin(uuid,uuid),public.organizer_invite_finish(uuid,uuid,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.organizer_invite_setup(uuid,uuid),public.organizer_invite_begin(uuid,uuid),public.organizer_invite_finish(uuid,uuid,integer) TO service_role;
DO $check$
BEGIN
 IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.organizer_invitations'::regclass)
 OR has_table_privilege('authenticated','public.organizer_invitations','SELECT')
 OR has_function_privilege('anon','public.organizer_invite_setup(uuid,uuid)','EXECUTE')
 OR has_function_privilege('authenticated','public.organizer_invite_staff(uuid,jsonb)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.organizer_invite_redeem(uuid,uuid,text,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'Organizer invitation access mismatch'; END IF;
END $check$;
COMMIT;
