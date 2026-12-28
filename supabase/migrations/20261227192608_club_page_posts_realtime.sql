-- TIER: 2
-- AUTHOR: World Hub
-- AFFECTS: supabase_realtime publication membership for public.social_page_posts
-- IRREVERSIBLE: no
-- WHY: Open club pages miss edits to a live report, including the final result.
--      The client subscribed but the publication did not include this table.
-- HOW: Publish identifiers and revision only. Existing RLS stays in force.
--      Readers refetch the visible content through the public page API.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '10s';

DO $pre$
BEGIN
  IF NOT EXISTS (
    SELECT FROM pg_publication
    WHERE pubname = 'supabase_realtime' AND pubinsert AND pubupdate AND NOT puballtables
  ) OR NOT EXISTS (
    SELECT FROM pg_class WHERE oid = 'public.social_page_posts'::regclass
      AND relrowsecurity AND relreplident = 'd'
  ) OR EXISTS (
    SELECT FROM pg_publication_tables WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public' AND tablename = 'social_page_posts'
  ) THEN
    RAISE EXCEPTION 'Unexpected social page post publication, identity or row security';
  END IF;
END $pre$;

ALTER PUBLICATION supabase_realtime
  ADD TABLE public.social_page_posts (id, page_id, updated_at);

DO $post$
BEGIN
  IF NOT EXISTS (
    SELECT FROM pg_publication_tables WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public' AND tablename = 'social_page_posts'
      AND cardinality(attnames) = 3
      AND attnames @> ARRAY['id','page_id','updated_at']::name[]
  ) THEN
    RAISE EXCEPTION 'Expected only post identity, page and revision';
  END IF;
END $post$;
COMMIT;
-- ROLLBACK as a separate migration:
-- ALTER PUBLICATION supabase_realtime DROP TABLE public.social_page_posts;
