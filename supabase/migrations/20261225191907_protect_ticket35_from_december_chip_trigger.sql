-- Protect Nightly 35K Tournament Ticket (ticket35) ad players from having their
-- bound ticket offer hijacked by the Dec 23-31 automatic 25-chip signup trigger.
-- Paid $1 VIP signups (smarter_private.vip_signup_promo_qualified) remain unaffected.
-- @live-proof: (SELECT position('ticket35' IN pg_get_functiondef('smarter_private.is_december_free_signup(uuid)'::regprocedure)) > 0 AND position('ticket35' IN pg_get_functiondef('public.fn_ca_signup_bonus_on_member()'::regprocedure)) > 0 AND position('ticket35' IN pg_get_functiondef('public.fn_ca_kingfish_signup_bonus_on_event()'::regprocedure)) > 0 AND position('40P01' IN pg_get_functiondef('public.fn_ca_signup_bonus_on_member()'::regprocedure)) > 0 AND position('40P01' IN pg_get_functiondef('public.fn_ca_kingfish_signup_bonus_on_event()'::regprocedure)) > 0)

-- Pre-flight pin: verify exact installed bodies read from pg_get_functiondef before replacing
DO $$ DECLARE f record; BEGIN FOR f IN SELECT * FROM (VALUES
  ('smarter_private.is_december_free_signup(uuid)', '07e5cebe53ea3fdc5fab89d3210e5cb3'),
  ('public.fn_ca_signup_bonus_on_member()', 'b887ec3a7f790344e7ec3d94f69cf49f'),
  ('public.fn_ca_kingfish_signup_bonus_on_event()', 'd6c32fdc3c9fa9cdb3bf76f1bfafee81')
) v(sig, hash) LOOP
  IF md5(pg_get_functiondef(to_regprocedure(f.sig))) <> f.hash THEN
    RAISE EXCEPTION 'unexpected installed body for %', f.sig;
  END IF;
END LOOP; END $$;

CREATE OR REPLACE FUNCTION smarter_private.is_december_free_signup(p_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p JOIN auth.users u ON u.id = p.id
     WHERE p.id = p_user_id
       AND LEAST(p.created_at, u.created_at) >= '2026-12-23 06:00:00+00'::timestamptz
       AND LEAST(p.created_at, u.created_at) <  '2027-01-01 06:00:00+00'::timestamptz
       AND NOT EXISTS (
         SELECT 1 FROM public.club_invite_promo_offers o
          WHERE o.user_id = p_user_id
            AND o.offer_type = 'ticket35'
            AND o.status IN ('pending', 'auto_issued', 'manual_review')
       )
  );
$function$;

CREATE OR REPLACE FUNCTION public.fn_ca_signup_bonus_on_member()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_claims text := current_setting('request.jwt.claims', true);
  v_role   text := current_setting('request.jwt.claim.role', true);
  v_sub    text := current_setting('request.jwt.claim.sub', true);
  v_state  text;
BEGIN
  IF COALESCE(current_setting('app.signup_bonus_door', true), '') = '1'
     OR COALESCE(NEW.status, 'active') NOT IN ('active', 'approved')
     OR NOT EXISTS (SELECT 1 FROM public.union_clubs uc
                     WHERE uc.club_id = NEW.club_id AND uc.union_id = 'fade0000-0000-0000-0000-000000000001')
     OR NOT EXISTS (SELECT 1 FROM public.profiles p
                     WHERE p.id = NEW.user_id
                       -- VIP_SIGNUP_PROMO_ALL_PLAYERS_NO_EXPIRY_20261215
                       -- TICKET35_PROTECTION_20261225: never steal a bound 35K Tournament Ticket with 25 chips
                       AND p.phone_verified IS TRUE
                       AND (
                         smarter_private.vip_signup_promo_qualified(NEW.user_id)
                         OR (
                           p.created_at >= '2026-12-23 06:00:00+00'::timestamptz
                           AND p.created_at < '2027-01-01 06:00:00+00'::timestamptz
                           AND NOT EXISTS (
                             SELECT 1 FROM public.club_invite_promo_offers o
                              WHERE o.user_id = NEW.user_id
                                AND o.offer_type = 'ticket35'
                                AND o.status IN ('pending', 'auto_issued', 'manual_review')
                           )
                         )
                       ))
  THEN
    RETURN NULL;
  END IF;

  BEGIN
    PERFORM set_config('request.jwt.claim.role', 'service_role', true);
    PERFORM set_config('request.jwt.claim.sub', '', true);
    PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
    PERFORM public.fn_ca_signup_bonus(NEW.user_id);
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('request.jwt.claim.role', COALESCE(v_role, ''), true);
    PERFORM set_config('request.jwt.claim.sub', COALESCE(v_sub, ''), true);
    PERFORM set_config('request.jwt.claims', COALESCE(v_claims, ''), true);
    GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE;
    IF v_state IN ('40P01', '40001', '55P03', '57014', '53300', '57P01', '57P02', '57P03') THEN
      RAISE;
    END IF;
    RAISE WARNING 'fn_ca_signup_bonus(%) on join failed: %', NEW.user_id, SQLERRM;
  END;

  PERFORM set_config('request.jwt.claim.role', COALESCE(v_role, ''), true);
  PERFORM set_config('request.jwt.claim.sub', COALESCE(v_sub, ''), true);
  PERFORM set_config('request.jwt.claims', COALESCE(v_claims, ''), true);
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_ca_kingfish_signup_bonus_on_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_kings constant uuid := 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
  v_claims text := current_setting('request.jwt.claims', true);
  v_role   text := current_setting('request.jwt.claim.role', true);
  v_sub    text := current_setting('request.jwt.claim.sub', true);
  v_state  text;
BEGIN
  IF TG_TABLE_NAME = 'club_invite_attributions'
     AND (to_jsonb(NEW) ->> 'status') IS DISTINCT FROM 'joined' THEN
    RETURN NULL;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
     WHERE p.id = NEW.user_id
       -- VIP_SIGNUP_PROMO_ALL_PLAYERS_NO_EXPIRY_20261215
       -- TICKET35_PROTECTION_20261225: never steal a bound 35K Tournament Ticket with 25 chips
       AND p.phone_verified IS TRUE
       AND (
         smarter_private.vip_signup_promo_qualified(NEW.user_id)
         OR (
           p.created_at >= '2026-12-23 06:00:00+00'::timestamptz
           AND p.created_at < '2027-01-01 06:00:00+00'::timestamptz
           AND NOT EXISTS (
             SELECT 1 FROM public.club_invite_promo_offers o
              WHERE o.user_id = NEW.user_id
                AND o.offer_type = 'ticket35'
                AND o.status IN ('pending', 'auto_issued', 'manual_review')
           )
         )
       )
  ) THEN
    RETURN NULL;
  END IF;

  BEGIN
    PERFORM set_config('request.jwt.claim.role', 'service_role', true);
    PERFORM set_config('request.jwt.claim.sub', '', true);
    PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
    PERFORM public.fn_ca_signup_bonus(NEW.user_id);
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('request.jwt.claim.role', COALESCE(v_role, ''), true);
    PERFORM set_config('request.jwt.claim.sub', COALESCE(v_sub, ''), true);
    PERFORM set_config('request.jwt.claims', COALESCE(v_claims, ''), true);
    GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE;
    IF v_state IN ('40P01', '40001', '55P03', '57014', '53300', '57P01', '57P02', '57P03') THEN
      RAISE;
    END IF;
    RAISE WARNING 'fn_ca_signup_bonus(%) failed: %', NEW.user_id, SQLERRM;
  END;

  PERFORM set_config('request.jwt.claim.role', COALESCE(v_role, ''), true);
  PERFORM set_config('request.jwt.claim.sub', COALESCE(v_sub, ''), true);
  PERFORM set_config('request.jwt.claims', COALESCE(v_claims, ''), true);
  RETURN NULL;
END;
$function$;
