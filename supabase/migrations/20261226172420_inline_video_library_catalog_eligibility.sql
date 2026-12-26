-- Inline the youtube_embed_failures anti-join into public.video_library_public_catalog
-- instead of calling un-inlinable SECURITY DEFINER fn_is_video_library_asset_eligible(id)
-- per row. Preserves security_barrier=true, security_invoker=true, service_role-only
-- SELECT grants, and exact eligibility semantics while allowing PostgreSQL to execute
-- a Hash Anti Join instead of 4,500+ nested subqueries per catalog request.
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '10s';

CREATE OR REPLACE VIEW public.video_library_public_catalog
WITH (security_barrier = true, security_invoker = true) AS
SELECT
  v.youtube_video_id,
  v.source_id,
  v.source_name,
  v.type,
  v.title,
  v.thumbnail_url,
  v.views_text,
  v.views_count,
  v.duration,
  v.published_at,
  v.scraped_at,
  v.tags,
  v.availability_status,
  v.embeddable,
  v.availability_checked_at,
  v.attribution_name,
  v.attribution_url,
  v.disclosure_kind,
  v.sponsor_name,
  v.made_for_kids,
  v.moderation_state,
  v.takedown_case_id,
  v.taken_down_at
FROM public.video_library_videos v
WHERE v.moderation_state = ANY (ARRAY['active'::text, 'restored'::text])
  AND v.taken_down_at IS NULL
  AND v.availability_status = 'verified'::text
  AND v.embeddable IS TRUE
  AND v.availability_checked_at IS NOT NULL
  AND v.availability_checked_at >= (now() - interval '7 days')
  AND v.availability_checked_at <= (now() + interval '5 minutes')
  AND v.type = ANY (ARRAY['cash'::text, 'tournament'::text, 'slots'::text, 'sports'::text])
  AND v.youtube_video_id ~ '^[A-Za-z0-9_-]{11}$'::text
  AND v.youtube_video_id NOT LIKE 'FAKE%'
  AND NOT EXISTS (
    SELECT 1
    FROM public.youtube_embed_failures f
    WHERE f.video_id = v.youtube_video_id
      AND f.verification_status = 'confirmed'
      AND f.resolved = false
  );

REVOKE ALL ON TABLE public.video_library_public_catalog FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.video_library_public_catalog TO service_role;
