-- Service-role RPC + immediate backfill syncing verified `ad_name`, `ad_id`,
-- `form_id`, and `offer_type` from `smarter_private.lead_contacts` and
-- `public.club_invite_ad_offer_map` into `public.meta_lead_ads_intake`.
-- Zero DDL locks on live tables; safe to call idempotently from cron/sweep.

CREATE FUNCTION public.fn_sync_meta_lead_intake_ad_names()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_from_contacts int := 0;
  v_from_map      int := 0;
  v_from_keywords int := 0;
BEGIN
  -- 1. Backfill missing ad_name / ad_id / form_id from smarter_private.lead_contacts
  UPDATE public.meta_lead_ads_intake m
     SET ad_name = COALESCE(NULLIF(btrim(m.ad_name), ''), left(NULLIF(btrim(lc.ad_name), ''), 160)),
         ad_id   = COALESCE(NULLIF(btrim(m.ad_id),   ''), left(NULLIF(btrim(lc.ad_id),   ''), 64)),
         form_id = COALESCE(NULLIF(btrim(m.form_id), ''), left(NULLIF(btrim(lc.form_id), ''), 64))
    FROM smarter_private.lead_contacts lc
   WHERE lc.meta_lead_id = m.leadgen_id
     AND (
       ((m.ad_name IS NULL OR btrim(m.ad_name) = '') AND lc.ad_name IS NOT NULL AND btrim(lc.ad_name) <> '')
       OR ((m.ad_id IS NULL OR btrim(m.ad_id) = '') AND lc.ad_id IS NOT NULL AND btrim(lc.ad_id) <> '')
       OR ((m.form_id IS NULL OR btrim(m.form_id) = '') AND lc.form_id IS NOT NULL AND btrim(lc.form_id) <> '')
     );
  GET DIAGNOSTICS v_from_contacts = ROW_COUNT;

  -- 2. Cross-fill missing ad_name, ad_id, and offer_type from club_invite_ad_offer_map
  UPDATE public.meta_lead_ads_intake m
     SET ad_name    = COALESCE(NULLIF(btrim(m.ad_name), ''), left(NULLIF(btrim(aom.label), ''), 160)),
         ad_id      = COALESCE(NULLIF(btrim(m.ad_id),   ''), left(NULLIF(btrim(aom.ad_or_campaign_id), ''), 64)),
         offer_type = COALESCE(NULLIF(btrim(m.offer_type), ''), NULLIF(btrim(aom.offer_type), ''))
    FROM public.club_invite_ad_offer_map aom
   WHERE (
       (m.ad_id IS NOT NULL AND btrim(m.ad_id) = aom.ad_or_campaign_id)
       OR (m.form_id IS NOT NULL AND btrim(m.form_id) = aom.ad_or_campaign_id)
       OR (m.ad_name IS NOT NULL AND aom.label IS NOT NULL AND lower(btrim(m.ad_name)) = lower(btrim(aom.label)))
     )
     AND (
       (m.ad_name IS NULL OR btrim(m.ad_name) = '')
       OR (m.ad_id IS NULL OR btrim(m.ad_id) = '')
       OR (m.offer_type IS NULL OR btrim(m.offer_type) = '')
     );
  GET DIAGNOSTICS v_from_map = ROW_COUNT;

  -- 3. Infer unambiguous offer_type from canonical ad_name patterns where still null
  UPDATE public.meta_lead_ads_intake m
     SET offer_type = CASE
           WHEN (m.ad_name ~* '(\mbankroll(\s*builder|\s*ad)?\M|\m25\s*(free\s*)?chips?\M|\mchips?\s*25\M)')
            AND NOT (m.ad_name ~* '(\m35k?\M|\mnightly\s*35\M|\mfree\s*ticket\M|\mtournament\s*ticket\M|\mticket\s*35\M)')
           THEN 'chips25'
           WHEN (m.ad_name ~* '(\m35k?\M|\mnightly\s*35\M|\mfree\s*ticket\M|\mtournament\s*ticket\M|\mticket\s*35\M)')
            AND NOT (m.ad_name ~* '(\mbankroll(\s*builder|\s*ad)?\M|\m25\s*(free\s*)?chips?\M|\mchips?\s*25\M)')
           THEN 'ticket35'
           ELSE m.offer_type
         END
   WHERE (m.offer_type IS NULL OR btrim(m.offer_type) = '')
     AND m.ad_name IS NOT NULL
     AND btrim(m.ad_name) <> ''
     AND (
       (m.ad_name ~* '(\mbankroll(\s*builder|\s*ad)?\M|\m25\s*(free\s*)?chips?\M|\mchips?\s*25\M)')
       <> (m.ad_name ~* '(\m35k?\M|\mnightly\s*35\M|\mfree\s*ticket\M|\mtournament\s*ticket\M|\mticket\s*35\M)')
     );
  GET DIAGNOSTICS v_from_keywords = ROW_COUNT;

  RETURN jsonb_build_object(
    'syncedFromContacts', v_from_contacts,
    'syncedFromOfferMap', v_from_map,
    'inferredFromKeywords', v_from_keywords
  );
END;
$$;

REVOKE ALL ON FUNCTION public.fn_sync_meta_lead_intake_ad_names() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_sync_meta_lead_intake_ad_names() TO service_role;

-- Execute once immediately to backfill all historical untagged leads.
SELECT public.fn_sync_meta_lead_intake_ad_names();
