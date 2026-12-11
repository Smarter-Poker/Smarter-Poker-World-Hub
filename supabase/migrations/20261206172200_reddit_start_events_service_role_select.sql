-- 20261206172200_reddit_start_events_service_role_select.sql
-- TIER:        2
-- AUTHOR:      cursor agent
-- AFFECTS:     grants on public.reddit_start_events and public.reddit_start_daily_funnel
-- IRREVERSIBLE: no
--
-- WHY:
--   The landing table was created with a broad service_role grant. The access
--   rule is to revoke every privilege from service_role and then grant only
--   the read it needs for the funnel.
--
-- HOW:
--   Revoke all from service_role on the table and the view, then grant select.
--
-- ROLLBACK:
--   GRANT ALL ON TABLE public.reddit_start_events TO service_role;
--   GRANT SELECT ON public.reddit_start_daily_funnel TO service_role;

BEGIN;

REVOKE ALL ON TABLE public.reddit_start_events FROM service_role;
GRANT SELECT ON TABLE public.reddit_start_events TO service_role;

REVOKE ALL ON public.reddit_start_daily_funnel FROM service_role;
GRANT SELECT ON public.reddit_start_daily_funnel TO service_role;

COMMIT;
