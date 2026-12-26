import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const MIGRATION = readFileSync(
  new URL('../supabase/migrations/20261226172420_inline_video_library_catalog_eligibility.sql', import.meta.url),
  'utf8',
);
const VIDEO_LIBRARY_PAGE = readFileSync(
  new URL('../pages/hub/video-library.js', import.meta.url),
  'utf8',
);

test('LAW: video_library_public_catalog inlines youtube_embed_failures anti-join instead of calling SECURITY DEFINER fn_is_video_library_asset_eligible per row', () => {
  assert.match(MIGRATION, /CREATE OR REPLACE VIEW public\.video_library_public_catalog/i);
  assert.match(MIGRATION, /security_barrier\s*=\s*true/i);
  assert.match(MIGRATION, /security_invoker\s*=\s*true/i);
  assert.match(MIGRATION, /NOT EXISTS\s*\(\s*SELECT 1\s+FROM public\.youtube_embed_failures/i);
  assert.doesNotMatch(
    MIGRATION.replace(/--[^\n]*/g, ''),
    /fn_is_video_library_asset_eligible/i,
    'video_library_public_catalog must not invoke un-inlinable SECURITY DEFINER fn_is_video_library_asset_eligible per row',
  );
  assert.match(MIGRATION, /REVOKE ALL ON TABLE public\.video_library_public_catalog FROM PUBLIC, anon, authenticated, service_role;/i);
  assert.match(MIGRATION, /GRANT SELECT ON TABLE public\.video_library_public_catalog TO service_role;/i);
});

test('LAW: Video Library catalog fetch retries transient 502/503/504 responses once while remaining fail-closed', () => {
  assert.match(VIDEO_LIBRARY_PAGE, /status === 502 \|\| status === 503 \|\| status === 504/);
  assert.match(VIDEO_LIBRARY_PAGE, /for \(let attempt = 0; attempt < 2; attempt \+= 1\)/);
  assert.match(VIDEO_LIBRARY_PAGE, /Video catalog refresh failed; showing the fail-closed empty state/);
});
