-- commander_subscriptions (the columns the function writes, with production's
-- defaults), its two triggers and set_subscription_tier_features as production
-- runs them, read 2026-12-31. The body is pinned by md5 in
-- home-game-subscription-defaults-postgres.test.mjs. Do not edit by hand.
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;
CREATE SCHEMA extensions;
CREATE TABLE public.commander_subscriptions(id uuid DEFAULT gen_random_uuid() PRIMARY KEY, venue_id integer, owner_id uuid, tier text NOT NULL,
  status text NOT NULL DEFAULT 'trialing', stripe_customer_id text, stripe_subscription_id text, monthly_price numeric NOT NULL, billing_email text NOT NULL,
  max_tables integer NOT NULL DEFAULT 5, max_staff integer NOT NULL DEFAULT 3, max_sms_per_month integer NOT NULL DEFAULT 100, features jsonb,
  trial_ends_at timestamptz DEFAULT (now() + interval '14 days'), created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
CREATE OR REPLACE FUNCTION public.set_subscription_tier_features()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions'
AS $function$
BEGIN
  CASE NEW.tier
    WHEN 'club', 'enterprise' THEN
      NEW.max_tables := 999;
      NEW.max_staff := 999;
      NEW.max_sms_per_month := 99999;
      NEW.monthly_price := COALESCE(NEW.monthly_price, 399.00);
      NEW.features := '{"club_page":true,"waitlist":true,"tournaments":true,"members_free":true,"basic_analytics":true,"floor_map":true,"dealers":true,"kiosk":true,"comps":true,"promotions":true,"staff_schedule":true,"tv_displays":true,"reports":true,"advanced_analytics":true,"paid_memberships":true,"time_billing":true,"membership_plans":true}'::jsonb;
    WHEN 'charity', 'professional' THEN
      NEW.max_tables := 15;
      NEW.max_staff := 10;
      NEW.max_sms_per_month := 500;
      NEW.monthly_price := COALESCE(NEW.monthly_price, 199.00);
      NEW.features := '{"club_page":true,"waitlist":true,"tournaments":true,"members_free":true,"basic_analytics":true,"floor_map":true,"dealers":true,"kiosk":true,"comps":true,"promotions":true,"staff_schedule":true,"tv_displays":true,"reports":true,"advanced_analytics":true,"paid_memberships":false,"time_billing":false,"membership_plans":false}'::jsonb;
    WHEN 'home_game', 'starter' THEN
      NEW.max_tables := 5;
      NEW.max_staff := 3;
      NEW.max_sms_per_month := 100;
      NEW.monthly_price := COALESCE(NEW.monthly_price, 99.00);
      NEW.features := '{"club_page":true,"waitlist":true,"tournaments":true,"members_free":true,"basic_analytics":true,"floor_map":false,"dealers":false,"kiosk":false,"comps":false,"promotions":false,"staff_schedule":false,"tv_displays":false,"reports":false,"advanced_analytics":false,"paid_memberships":false,"time_billing":false,"membership_plans":false}'::jsonb;
    ELSE
      RAISE NOTICE 'Unknown tier: %, skipping feature assignment', NEW.tier;
  END CASE;
  RETURN NEW;
END;
$function$;
CREATE TRIGGER set_tier_features_on_insert BEFORE INSERT ON public.commander_subscriptions FOR EACH ROW EXECUTE FUNCTION public.set_subscription_tier_features();
CREATE TRIGGER set_tier_features_on_update BEFORE UPDATE OF tier ON public.commander_subscriptions FOR EACH ROW WHEN ((old.tier IS DISTINCT FROM new.tier)) EXECUTE FUNCTION public.set_subscription_tier_features();
REVOKE ALL ON FUNCTION public.set_subscription_tier_features() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_subscription_tier_features() TO service_role;
