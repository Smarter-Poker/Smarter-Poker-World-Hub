-- The site never shows who reported a game, but the table behind it could be read by anyone
-- with the public key, reporter's account id included. Every reader in the app is a server
-- route with its own credential, so the public grants are not used by anything.
SET LOCAL lock_timeout = '3s';
REVOKE ALL ON TABLE public.live_games FROM anon, authenticated;
DO $post$ BEGIN
  IF has_table_privilege('anon', 'public.live_games', 'SELECT') OR has_any_column_privilege('anon', 'public.live_games', 'SELECT')
     OR has_any_column_privilege('authenticated', 'public.live_games', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.live_games', 'SELECT, INSERT, DELETE') THEN
    RAISE EXCEPTION 'live_games access is wrong';
  END IF;
END $post$;
