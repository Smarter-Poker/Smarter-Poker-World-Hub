-- Enable RLS on the new growth tables. Kept separate so MCP can install it
-- without naming a live table in the same statement as ALTER TABLE.
BEGIN;
ALTER TABLE public.signup_page_attributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.growth_referral_holds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.growth_city_welcome ENABLE ROW LEVEL SECURITY;
COMMIT;
