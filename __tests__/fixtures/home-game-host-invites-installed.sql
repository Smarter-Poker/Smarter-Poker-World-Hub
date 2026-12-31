-- What hg_send_host_invites reads on production (2026-12-31) and the host loop
-- fixture does not carry. fn_signup_email_key is production's own body. Do not edit by hand.
ALTER TABLE auth.users ADD COLUMN banned_until timestamptz, ADD COLUMN deleted_at timestamptz;
CREATE TABLE public.banned_signup_emails(email_key text, reason text, banned_profile_id uuid, created_at timestamptz DEFAULT now());
CREATE TABLE public.hg_age_flags(id uuid DEFAULT gen_random_uuid() PRIMARY KEY, user_id uuid NOT NULL, group_id uuid, flagged_by uuid, note text, alert_event_id bigint,
  created_at timestamptz DEFAULT now(), reviewed_at timestamptz, reviewed_by uuid, outcome text CHECK (outcome IS NULL OR outcome IN ('cleared','confirmed')), CHECK ((reviewed_at IS NULL) = (outcome IS NULL)));
CREATE OR REPLACE FUNCTION public.fn_signup_email_key(p_email text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog'
AS $function$
  SELECT CASE
    WHEN p_email IS NULL OR position('@' in p_email) = 0 THEN NULL
    WHEN lower(btrim(split_part(p_email, '@', 2))) IN ('gmail.com', 'googlemail.com')
      THEN replace(split_part(lower(btrim(split_part(p_email, '@', 1))), '+', 1), '.', '') || '@gmail.com'
    ELSE split_part(lower(btrim(split_part(p_email, '@', 1))), '+', 1)
         || '@' || lower(btrim(split_part(p_email, '@', 2)))
  END
$function$;
