-- Wave 8: service_role-only public.fn_record_lead_bounce(text) RPC so Resend
-- bounce/complaint webhooks immediately suppress dead Meta Lead contacts in
-- smarter_private.lead_contacts (function-only, zero table locks).

DO $$
BEGIN
    IF to_regprocedure('public.fn_record_lead_bounce(text)') IS NOT NULL THEN
        RAISE EXCEPTION 'public.fn_record_lead_bounce(text) already exists';
    END IF;
END $$;

CREATE OR REPLACE FUNCTION public.fn_record_lead_bounce(p_email text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, smarter_private, pg_temp
AS $$
DECLARE
    v_norm text := lower(trim(COALESCE(p_email, '')));
    v_updated integer := 0;
BEGIN
    IF v_norm = '' OR length(v_norm) > 254 OR position('@' IN v_norm) = 0 THEN
        RETURN 0;
    END IF;

    UPDATE smarter_private.lead_contacts
    SET bounced_at = COALESCE(bounced_at, now()),
        updated_at = now()
    WHERE lower(trim(email)) = v_norm
      AND bounced_at IS NULL;

    GET DIAGNOSTICS v_updated = ROW_COUNT;
    RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_record_lead_bounce(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_record_lead_bounce(text) TO service_role;
