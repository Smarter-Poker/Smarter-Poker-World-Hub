-- Self-healing Meta Lead Ads `ad_name` / `ad_id` / `offer_type` synchronization.
-- Prevents `public.meta_lead_ads_intake` from ever landing with NULL `ad_name`
-- regardless of whether `meta-leads` webhook, `lead-prefill-link`, or Mac
-- `lead_watcher` `LIST_SYNC` (`smarter_private.lead_contacts`) arrives first.

CREATE FUNCTION public.fn_meta_lead_intake_sync_ad_name()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_lc_ad_name text;
  v_lc_ad_id   text;
  v_lc_form_id text;
  v_map_label  text;
  v_map_ad_id  text;
  v_map_offer  text;
  v_has_35     boolean;
  v_has_25     boolean;
BEGIN
  IF NEW.leadgen_id IS NOT NULL AND (
    NEW.ad_name IS NULL OR btrim(NEW.ad_name) = '' OR
    NEW.ad_id   IS NULL OR btrim(NEW.ad_id)   = '' OR
    NEW.form_id IS NULL OR btrim(NEW.form_id) = ''
  ) THEN
    SELECT NULLIF(btrim(lc.ad_name), ''),
           NULLIF(btrim(lc.ad_id), ''),
           NULLIF(btrim(lc.form_id), '')
      INTO v_lc_ad_name, v_lc_ad_id, v_lc_form_id
      FROM smarter_private.lead_contacts lc
     WHERE lc.meta_lead_id = NEW.leadgen_id
     LIMIT 1;

    IF (NEW.ad_name IS NULL OR btrim(NEW.ad_name) = '') AND v_lc_ad_name IS NOT NULL THEN
      NEW.ad_name := left(v_lc_ad_name, 160);
    END IF;
    IF (NEW.ad_id IS NULL OR btrim(NEW.ad_id) = '') AND v_lc_ad_id IS NOT NULL THEN
      NEW.ad_id := left(v_lc_ad_id, 64);
    END IF;
    IF (NEW.form_id IS NULL OR btrim(NEW.form_id) = '') AND v_lc_form_id IS NOT NULL THEN
      NEW.form_id := left(v_lc_form_id, 64);
    END IF;
  END IF;

  IF (NEW.ad_name IS NULL OR btrim(NEW.ad_name) = '') AND NEW.ad_id IS NOT NULL AND btrim(NEW.ad_id) <> '' THEN
    SELECT NULLIF(btrim(m.label), ''), NULLIF(btrim(m.offer_type), '')
      INTO v_map_label, v_map_offer
      FROM public.club_invite_ad_offer_map m
     WHERE m.ad_or_campaign_id = btrim(NEW.ad_id)
     LIMIT 1;
    IF v_map_label IS NOT NULL THEN
      NEW.ad_name := left(v_map_label, 160);
    END IF;
    IF (NEW.offer_type IS NULL OR btrim(NEW.offer_type) = '') AND v_map_offer IS NOT NULL THEN
      NEW.offer_type := v_map_offer;
    END IF;
  END IF;

  IF (NEW.ad_id IS NULL OR btrim(NEW.ad_id) = '') AND NEW.ad_name IS NOT NULL AND btrim(NEW.ad_name) <> '' THEN
    SELECT NULLIF(btrim(m.ad_or_campaign_id), ''), NULLIF(btrim(m.offer_type), '')
      INTO v_map_ad_id, v_map_offer
      FROM public.club_invite_ad_offer_map m
     WHERE lower(btrim(COALESCE(m.label, ''))) = lower(btrim(NEW.ad_name))
     LIMIT 1;
    IF v_map_ad_id IS NOT NULL THEN
      NEW.ad_id := left(v_map_ad_id, 64);
    END IF;
    IF (NEW.offer_type IS NULL OR btrim(NEW.offer_type) = '') AND v_map_offer IS NOT NULL THEN
      NEW.offer_type := v_map_offer;
    END IF;
  END IF;

  IF (NEW.offer_type IS NULL OR btrim(NEW.offer_type) = '') AND (NEW.ad_id IS NOT NULL OR NEW.form_id IS NOT NULL) THEN
    SELECT NULLIF(btrim(m.offer_type), '')
      INTO v_map_offer
      FROM public.club_invite_ad_offer_map m
     WHERE m.ad_or_campaign_id IN (btrim(COALESCE(NEW.ad_id, '')), btrim(COALESCE(NEW.form_id, '')))
     LIMIT 1;
    IF v_map_offer IS NOT NULL THEN
      NEW.offer_type := v_map_offer;
    END IF;
  END IF;

  IF (NEW.offer_type IS NULL OR btrim(NEW.offer_type) = '') AND NEW.ad_name IS NOT NULL AND btrim(NEW.ad_name) <> '' THEN
    v_has_35 := NEW.ad_name ~* '(\m35k?\M|\mnightly\s*35\M|\mfree\s*ticket\M|\mtournament\s*ticket\M|\mticket\s*35\M)';
    v_has_25 := NEW.ad_name ~* '(\mbankroll(\s*builder|\s*ad)?\M|\m25\s*(free\s*)?chips?\M|\mchips?\s*25\M)';
    IF v_has_25 AND NOT v_has_35 THEN
      NEW.offer_type := 'chips25';
    ELSIF v_has_35 AND NOT v_has_25 THEN
      NEW.offer_type := 'ticket35';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_meta_lead_intake_sync_ad_name() FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.fn_lead_contacts_propagate_ad_name()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF NEW.meta_lead_id IS NULL OR btrim(NEW.meta_lead_id) = '' THEN
    RETURN NEW;
  END IF;

  IF (NEW.ad_name IS NOT NULL AND btrim(NEW.ad_name) <> '')
     OR (NEW.ad_id IS NOT NULL AND btrim(NEW.ad_id) <> '')
     OR (NEW.form_id IS NOT NULL AND btrim(NEW.form_id) <> '') THEN
    UPDATE public.meta_lead_ads_intake m
       SET ad_name = COALESCE(NULLIF(btrim(m.ad_name), ''), NULLIF(btrim(NEW.ad_name), '')),
           ad_id   = COALESCE(NULLIF(btrim(m.ad_id),   ''), NULLIF(btrim(NEW.ad_id),   '')),
           form_id = COALESCE(NULLIF(btrim(m.form_id), ''), NULLIF(btrim(NEW.form_id), ''))
     WHERE m.leadgen_id = NEW.meta_lead_id
       AND (
         (m.ad_name IS NULL OR btrim(m.ad_name) = '')
         OR (m.ad_id IS NULL OR btrim(m.ad_id) = '')
         OR (m.form_id IS NULL OR btrim(m.form_id) = '')
       );
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_lead_contacts_propagate_ad_name() FROM PUBLIC, anon, authenticated;
