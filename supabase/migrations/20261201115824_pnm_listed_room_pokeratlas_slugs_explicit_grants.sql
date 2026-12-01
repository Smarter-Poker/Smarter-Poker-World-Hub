-- Explicit table access: the view is revoked from every role, service_role
-- included, and only SELECT is granted back to service_role (the collectors).
revoke all on public.pnm_listed_room_pokeratlas_slugs from public, anon, authenticated, service_role;
grant select on public.pnm_listed_room_pokeratlas_slugs to service_role;
