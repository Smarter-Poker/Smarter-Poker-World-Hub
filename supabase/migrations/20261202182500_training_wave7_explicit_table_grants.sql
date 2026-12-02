-- Wave 7 Explicit Table Access Boundaries
-- Declares explicit least-privilege REVOKE/GRANT boundaries for Wave 7 training tables
-- (Supabase removes implicit grants; service_role handles API writes, authenticated/anon read via RLS).

REVOKE ALL ON TABLE public.training_pvp_ratings FROM public, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.training_pvp_ratings TO anon, authenticated;
GRANT ALL ON TABLE public.training_pvp_ratings TO service_role;

REVOKE ALL ON TABLE public.training_pvp_matches FROM public, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.training_pvp_matches TO authenticated;
GRANT ALL ON TABLE public.training_pvp_matches TO service_role;

REVOKE ALL ON TABLE public.training_custom_solve_queue FROM public, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.training_custom_solve_queue TO authenticated;
GRANT ALL ON TABLE public.training_custom_solve_queue TO service_role;
