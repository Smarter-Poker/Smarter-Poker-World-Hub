-- Align public.signup_health_view (and by delegation public.auth_health_view)
-- with canonical smarter_private.sp_real_humans so DB-level signup counts
-- exclude soft-deleted PostDeploy/crest_cert certification users, horses,
-- probe accounts, internal domains, and active ca_cert_accounts.
-- Applied live to PokerIQ-Production (kuklfnapbkmacvwxktbh) as migration
-- version 20261220103158.

CREATE OR REPLACE VIEW public.signup_health_view
WITH (security_invoker = false) AS
WITH real_users AS (
    SELECT h.created_at
    FROM smarter_private.sp_real_humans h
)
SELECT
    (SELECT count(*) AS count
     FROM real_users
     WHERE real_users.created_at > (now() - '00:15:00'::interval)) AS new_users_15m,
    (SELECT count(*) AS count
     FROM real_users
     WHERE real_users.created_at > (now() - '01:00:00'::interval)) AS new_users_1h,
    (SELECT count(*) AS count
     FROM real_users
     WHERE real_users.created_at > (now() - '24:00:00'::interval)) AS new_users_24h,
    (SELECT max(real_users.created_at) AS max
     FROM real_users) AS last_signup_at,
    (SELECT count(*) AS count
     FROM public.probe_heartbeats
     WHERE probe_heartbeats.occurred_at > (now() - '00:15:00'::interval)) AS probe_runs_15m,
    (SELECT count(*) AS count
     FROM public.probe_heartbeats
     WHERE probe_heartbeats.occurred_at > (now() - '01:00:00'::interval)) AS probe_runs_1h,
    (SELECT count(*) AS count
     FROM public.probe_heartbeats
     WHERE probe_heartbeats.occurred_at > (now() - '00:15:00'::interval)
       AND probe_heartbeats.status = 'ok'::text) AS probe_ok_15m,
    (SELECT count(*) AS count
     FROM public.probe_heartbeats
     WHERE probe_heartbeats.occurred_at > (now() - '01:00:00'::interval)
       AND probe_heartbeats.status = 'failed'::text) AS probe_failed_1h,
    (SELECT max(probe_heartbeats.occurred_at) AS max
     FROM public.probe_heartbeats) AS last_probe_at,
    (SELECT count(*) AS count
     FROM public.signup_errors
     WHERE signup_errors.occurred_at > (now() - '01:00:00'::interval)) AS errors_1h,
    (SELECT count(*) AS count
     FROM public.signup_errors
     WHERE signup_errors.occurred_at > (now() - '24:00:00'::interval)) AS errors_24h,
    (SELECT max(signup_errors.occurred_at) AS max
     FROM public.signup_errors) AS last_error_at;

REVOKE ALL ON public.signup_health_view FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.signup_health_view TO service_role;
