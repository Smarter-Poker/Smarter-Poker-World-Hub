/**
 * WORLD HUB PHASE 12: ZERO RETIRED VIDEO WATCH 404 FORTRESS
 * =========================================================
 * Prevents retired/curated/blocked 11-char YouTube video watch URLs that
 * previously appeared in sitemap-videos.xml from returning HTTP 404 and
 * failing Google Search Console "All submitted pages -> Not found (404)"
 * validation, while keeping HTTP 404 for malformed non-YouTube IDs.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

test('Phase 12: watch/[videoId]/[[...slug]].js permanently 308-redirects blocked or retired YouTube IDs while 404ing malformed IDs', () => {
  const src = fs.readFileSync(
    path.join(ROOT, 'pages/hub/video-library/watch/[videoId]/[[...slug]].js'),
    'utf8'
  );
  assert.match(src, /if \(hasTemplateSeekParam \|\| BLOCKED_VIDEO_LIBRARY_IDS\.includes\(videoId\)\)/);
  assert.match(
    src,
    /if \(!video \|\| !isVideoLibraryVideoAllowed\(video\) \|\| !isCuratedFeedVideo\(video\)\) \{[\s\S]*?return \{ redirect: \{ destination: '\/hub\/video-library', permanent: true \} \};/
  );
  assert.match(src, /return \{ notFound: true \};/);
});
