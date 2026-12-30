-- TIER: 2. Public business directory candidates only. No sender reads this table.
-- @live-proof: to_regprocedure('public.organizer_contacts(text,text,jsonb)') IS NOT NULL
-- ROLLBACK: retain observations privately and remove service access.
-- BEGIN;
-- REVOKE EXECUTE ON FUNCTION public.organizer_contacts(text,text,jsonb), public.organizer_contact_blocks(jsonb) FROM service_role;
-- COMMIT;
BEGIN;
SET LOCAL lock_timeout='3s';
CREATE TABLE public.organizer_business_contacts (
 kind text NOT NULL CHECK(kind IN ('venue','social','lead')), target_id text NOT NULL,
 website text NOT NULL, checked_at timestamptz, requested_at timestamptz, request_id uuid,
 contacts jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(contacts)='array' AND jsonb_array_length(contacts)<=20),
 PRIMARY KEY(kind,target_id)
);
ALTER TABLE public.organizer_business_contacts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.organizer_business_contacts FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY organizer_business_private ON public.organizer_business_contacts FOR ALL TO service_role USING(false) WITH CHECK(false);

CREATE FUNCTION public.organizer_contact_blocked(mail text,phone text,handle text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH n AS (SELECT lower(nullif(trim(mail),'')) m, nullif(regexp_replace(phone,'[^0-9]','','g'),'') p)
 SELECT EXISTS(SELECT FROM public.growth_suppressions s,n WHERE
  (s.suppression_type='email' AND s.normalized_value=m) OR
  (s.suppression_type='handle' AND s.normalized_value=lower(nullif(handle,''))) OR
  (s.suppression_type='phone' AND s.normalized_value IN (p,'+'||p,right(p,10),'1'||right(p,10),'+1'||right(p,10))))
 OR EXISTS(SELECT FROM public.newsletter_subscribers u,n WHERE u.is_active IS NOT TRUE AND lower(u.email)=m)
 OR EXISTS(SELECT FROM public.commander_sms_opt_outs o,n WHERE o.opted_out AND o.phone_digits10=right(p,10))
$$;
REVOKE ALL ON FUNCTION public.organizer_contact_blocked(text,text,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.organizer_contact_blocks(p_rows jsonb) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(r->>'id'),'[]') FROM jsonb_array_elements(p_rows->'rows') r
 WHERE public.organizer_contact_blocked(r->>'email',NULL,NULL)
 OR public.organizer_contact_blocked(r->>'recipient',NULL,NULL)
 OR EXISTS(SELECT FROM public.poker_venues v WHERE r->>'kind'='venue' AND v.id::text=r->>'id'
   AND public.organizer_contact_blocked(v.email,v.phone,NULL))
 OR EXISTS(SELECT FROM public.growth_social_leads l WHERE r->>'kind'='social' AND l.id::text=r->>'id'
   AND public.organizer_contact_blocked(l.extracted_email,NULL,l.normalized_handle))
 OR EXISTS(SELECT FROM public.growth_captured_leads l WHERE r->>'kind'='lead' AND l.id::text=r->>'id'
   AND public.organizer_contact_blocked(l.email,l.phone_e164,NULL))
$$;
REVOKE ALL ON FUNCTION public.organizer_contact_blocks(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.organizer_contact_blocks(jsonb) TO service_role;

CREATE FUNCTION public.organizer_contacts(p_kind text,p_id text,p_input jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 site text; typ text; mail text; ph text; handle text; op text:=p_input->>'action';
 snap public.organizer_business_contacts; item jsonb; result jsonb:='[]'; root_url text;
BEGIN
 IF p_kind='venue' THEN
  SELECT website,venue_type,email,phone INTO site,typ,mail,ph FROM public.poker_venues
  WHERE id::text=p_id AND is_active AND NOT coalesce(is_suppressed,false) AND NOT coalesce(is_sandbox,false)
  AND canonical_venue_id IS NULL AND retired_at IS NULL AND home_group_id IS NULL
  AND venue_type IN ('casino','poker_room','poker_club','charity');
 ELSIF p_kind='social' THEN
  SELECT extracted_website,vertical,extracted_email,normalized_handle INTO site,typ,mail,handle FROM public.growth_social_leads
  WHERE id::text=p_id AND status IN ('found','reviewed','messaged','replied','qualified','approved','contacted')
  AND captured_lead_id IS NULL AND nullif(matched_venue_slug,'') IS NULL
  AND vertical IN ('poker_clubs','charities','bar_leagues','college_corporate');
 ELSIF p_kind='lead' THEN
  SELECT tool_config->>'business_website',vertical,email,phone_e164 INTO site,typ,mail,ph FROM public.growth_captured_leads
  WHERE id::text=p_id AND converted_user_id IS NULL AND roster_quarantined_at IS NULL
  AND coalesce(triage_status,'') NOT IN ('suppressed','rejected','spam','dismissed')
  AND vertical IN ('poker_clubs','charities','bar_leagues','college_corporate');
 END IF;
 site:=regexp_replace(trim(site),'^http:','https:');
 IF site IS NULL OR length(site)>2048 OR site !~ '^https://[a-zA-Z0-9.-]+(/[a-zA-Z0-9./_-]*)?$'
 OR typ IS NULL OR public.organizer_contact_blocked(mail,ph,handle) THEN
  RETURN jsonb_build_object('blocked','No eligible public website','contacts','[]'::jsonb);
 END IF;
 IF op='reserve' THEN
  INSERT INTO public.organizer_business_contacts AS b(kind,target_id,website,requested_at,request_id)
  VALUES(p_kind,p_id,site,now(),gen_random_uuid()) ON CONFLICT(kind,target_id) DO UPDATE
   SET requested_at=now(), request_id=gen_random_uuid(), website=site,
    contacts=CASE WHEN b.website=site THEN b.contacts ELSE '[]'::jsonb END,
    checked_at=CASE WHEN b.website=site THEN b.checked_at END
   WHERE b.requested_at IS NULL OR b.requested_at<now()-interval '10 minutes' RETURNING * INTO snap;
  IF NOT FOUND THEN RAISE EXCEPTION 'Already checked recently' USING ERRCODE='PT429'; END IF;
  RETURN jsonb_build_object('website',site,'type',typ,'requestId',snap.request_id,'blocked',NULL);
 ELSIF op='save' THEN
  SELECT * INTO snap FROM public.organizer_business_contacts WHERE kind=p_kind AND target_id=p_id FOR UPDATE;
  IF snap.request_id IS NULL OR snap.request_id::text IS DISTINCT FROM p_input->>'requestId'
    OR snap.requested_at<now()-interval '2 minutes' OR snap.website<>site OR p_input->>'website' IS DISTINCT FROM site
    THEN RAISE EXCEPTION 'Listing changed' USING ERRCODE='PT409'; END IF;
  IF jsonb_typeof(p_input->'contacts') IS DISTINCT FROM 'array' OR jsonb_array_length(p_input->'contacts') NOT BETWEEN 1 AND 20
    THEN RAISE EXCEPTION 'Invalid contacts' USING ERRCODE='22023'; END IF;
  root_url:=lower(split_part(site,'/',3));
  FOR item IN SELECT jsonb_array_elements(p_input->'contacts') LOOP
   IF NOT coalesce(length(item->>'value') BETWEEN 1 AND 2048 AND length(item->>'sourceUrl')<=2048
    AND item->>'sourceUrl' ~ '^https://[a-z0-9.-]+/[a-zA-Z0-9./_-]*$' AND split_part(item->>'sourceUrl','/',3)=root_url
    AND CASE item->>'type'
     WHEN 'email' THEN item->>'value' ~ '^[a-z]{2,32}@[a-z0-9.-]+$' AND split_part(item->>'value','@',2)=regexp_replace(root_url,'^www[.]','')
     WHEN 'phone' THEN item->>'value' ~ '^[+][0-9]{7,15}$'
     WHEN 'social' THEN item->>'value' ~ '^https://(www[.])?(facebook[.]com|instagram[.]com|linkedin[.]com|x[.]com|twitter[.]com)/[a-zA-Z0-9./_-]+$'
     WHEN 'website' THEN item->>'value'='https://'||root_url||'/'
     WHEN 'contact' THEN item->>'value' ~ '^https://[a-z0-9.-]+/[a-zA-Z0-9./_-]*$' AND split_part(item->>'value','/',3)=root_url
     ELSE false END,false) THEN RAISE EXCEPTION 'Invalid observation' USING ERRCODE='22023'; END IF;
   IF NOT public.organizer_contact_blocked(CASE WHEN item->>'type'='email' THEN item->>'value' END,
      CASE WHEN item->>'type'='phone' THEN item->>'value' END,
      CASE WHEN item->>'type'='social' THEN regexp_replace(rtrim(item->>'value','/'),'^.*/','') END)
     AND NOT result @> jsonb_build_array(jsonb_build_object('type',item->>'type','value',item->>'value')) THEN
    result:=result||jsonb_build_object('type',item->>'type','value',item->>'value','sourceUrl',item->>'sourceUrl','foundAt',now());
   END IF;
  END LOOP;
  UPDATE public.organizer_business_contacts SET checked_at=now(),contacts=result,request_id=NULL
   WHERE kind=p_kind AND target_id=p_id RETURNING * INTO snap;
 ELSIF op='read' THEN
  SELECT * INTO snap FROM public.organizer_business_contacts WHERE kind=p_kind AND target_id=p_id AND website=site;
  SELECT coalesce(jsonb_agg(c),'[]') INTO result FROM jsonb_array_elements(snap.contacts) c
   WHERE NOT public.organizer_contact_blocked(CASE WHEN c->>'type'='email' THEN c->>'value' END,
     CASE WHEN c->>'type'='phone' THEN c->>'value' END,
     CASE WHEN c->>'type'='social' THEN regexp_replace(rtrim(c->>'value','/'),'^.*/','') END);
 ELSE RAISE EXCEPTION 'Invalid operation' USING ERRCODE='22023'; END IF;
 RETURN jsonb_build_object('website',site,'contacts',result,'checkedAt',snap.checked_at,'blocked',NULL);
END $$;
REVOKE ALL ON FUNCTION public.organizer_contacts(text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.organizer_contacts(text,text,jsonb) TO service_role;
DO $check$
BEGIN
 IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.organizer_business_contacts'::regclass)
 OR has_table_privilege('authenticated','public.organizer_business_contacts','SELECT')
 OR has_function_privilege('anon','public.organizer_contacts(text,text,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'Contact data must remain private'; END IF;
END $check$;
COMMIT;
