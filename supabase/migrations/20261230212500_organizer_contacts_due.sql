-- TIER: 2. Read-only selection of public business listings due for a contact check.
-- No table is altered. Nothing here sends, enqueues or exposes a contact.
-- @live-proof: to_regprocedure('public.organizer_contacts_due(integer)') IS NOT NULL
-- WHY: the first scan reached 135 venues once and nothing continued it, so
-- new and changed listings never received a contact check.
-- ROLLBACK
-- BEGIN;
-- DROP FUNCTION public.organizer_contacts_due(integer);
-- COMMIT;
BEGIN;
SET LOCAL lock_timeout='3s';
CREATE FUNCTION public.organizer_contacts_due(p_limit integer)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH eligible AS (
  SELECT v.id::text id, regexp_replace(trim(v.website),'^http:','https:') site, v.email, v.phone
  FROM public.poker_venues v
  WHERE v.is_active AND NOT coalesce(v.is_suppressed,false) AND NOT coalesce(v.is_sandbox,false)
  AND v.canonical_venue_id IS NULL AND v.retired_at IS NULL AND v.home_group_id IS NULL
  AND v.venue_type IN ('casino','poker_room','poker_club','charity') AND nullif(trim(v.website),'') IS NOT NULL
 ), hosts AS (
  SELECT *, regexp_replace(lower(split_part(site,'/',3)),'^www[.]','') host FROM eligible
 ), counted AS (
  -- A domain shared by several rooms cannot attribute a contact to one of them.
  SELECT *, count(*) OVER (PARTITION BY host) sharing FROM hosts
 ), due AS (
  SELECT c.id, b.requested_at FROM counted c
  LEFT JOIN public.organizer_business_contacts b ON b.kind='venue' AND b.target_id=c.id
  WHERE c.sharing=1 AND length(c.site)<=2048 AND c.site ~ '^https://[a-zA-Z0-9.-]+(/[a-zA-Z0-9./_-]*)?$'
  -- A failed attempt also waits, so one refusing website cannot starve the rest.
  AND (b.requested_at IS NULL OR b.requested_at<now()-interval '30 days'
    OR (b.website<>c.site AND b.requested_at<now()-interval '1 day'))
  AND NOT public.organizer_contact_blocked(c.email,c.phone,NULL)
  ORDER BY b.requested_at NULLS FIRST, c.id::bigint LIMIT least(greatest(coalesce(p_limit,0),0),48)
 )
 SELECT coalesce(jsonb_agg(id ORDER BY requested_at NULLS FIRST, id::bigint),'[]') FROM due
$$;
REVOKE ALL ON FUNCTION public.organizer_contacts_due(integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.organizer_contacts_due(integer) TO service_role;
DO $check$
BEGIN
 IF has_function_privilege('anon','public.organizer_contacts_due(integer)','EXECUTE')
 OR has_function_privilege('authenticated','public.organizer_contacts_due(integer)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.organizer_contacts_due(integer)','EXECUTE')
 THEN RAISE EXCEPTION 'Contact schedule must remain private'; END IF;
END $check$;
COMMIT;
