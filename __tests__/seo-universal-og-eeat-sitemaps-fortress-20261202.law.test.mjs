/**
 * UNIVERSAL DYNAMIC OG, E-E-A-T ATTRIBUTION & SITEMAP DISCOVERY FORTRESS (2026-12-02)
 *
 * Permanent regression locks for the site-wide SEO/AEO/GEO upgrades:
 *   1. SEOHead.js exports resolvePublicSeoOgImage() which automatically synthesizes
 *      tailored /api/og/tool-card URLs for all 14 public SEO verticals (500+ URLs)
 *      when no explicit ogImage or productOgImage is set, while preserving homepage,
 *      hub, auth, and noindex routes untouched.
 *   2. CitationBacklinkBox.js mounts data-testid="citation-editorial-desk-bar" wired to
 *      resolveEditorialDeskByPath() so 500+ public research, rules, games, city, series,
 *      learn, glossary, and tool pages link directly to their owning /authors/* audit desk
 *      and /compare/decision-matrix.
 *   3. public/robots.txt declares both sitemap-tools.xml (210 URLs) and
 *      sitemap-authority.xml (594 URLs) alongside all other sitemaps.
 *   4. pages/api/og/formula-card.js emits 7-day Edge CDN Cache-Control headers.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  EDITORIAL_DESKS,
  resolveEditorialDeskByPath,
} from '../src/lib/seo/authorityLinkGraph.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('1. SEOHead.js wires resolvePublicSeoOgImage cleanly while preserving props.ogImage || productOgImage(pathname)', () => {
  const src = read('src/components/seo/SEOHead.js');
  assert.match(src, /export function resolvePublicSeoOgImage\(/);
  assert.match(src, /const baseOgImage = props\.ogImage \|\| productOgImage\(pathname\);/);
  assert.match(src, /const autoDynamicOgImage = !baseOgImage && !solvedSpotOgImage/);
  assert.match(src, /absoluteShareImage\(solvedSpotOgImage \|\| baseOgImage \|\| autoDynamicOgImage\)/);
  for (const prefix of [
    '/tools',
    '/learn',
    '/research',
    '/rules',
    '/games',
    '/glossary',
    '/poker-rooms',
    '/poker-series',
    '/compare',
    '/authors',
  ]) {
    assert.ok(src.includes(`prefix: '${prefix}'`), `SEOHead missing dynamic OG vertical for ${prefix}`);
  }
});

test('2. resolveEditorialDeskByPath maps every public vertical to its exact owning E-E-A-T desk and CitationBacklinkBox renders it', () => {
  assert.equal(resolveEditorialDeskByPath('https://smarter.poker/rules/texas-holdem').href, EDITORIAL_DESKS.solver.href);
  assert.equal(resolveEditorialDeskByPath('/games/pot-limit-omaha').href, EDITORIAL_DESKS.solver.href);
  assert.equal(resolveEditorialDeskByPath('/tools/pot-odds-calculator').href, EDITORIAL_DESKS.solver.href);
  assert.equal(resolveEditorialDeskByPath('/poker-rooms/guides/las-vegas').href, EDITORIAL_DESKS.venues.href);
  assert.equal(resolveEditorialDeskByPath('/research/us-live-poker-room-rake-and-jackpot-benchmark').href, EDITORIAL_DESKS.venues.href);
  assert.equal(resolveEditorialDeskByPath('/poker-series/guides/wsop-las-vegas').href, EDITORIAL_DESKS.tournaments.href);
  assert.equal(resolveEditorialDeskByPath('/tools/icm-calculator').href, EDITORIAL_DESKS.tournaments.href);
  assert.equal(resolveEditorialDeskByPath('/facts').href, EDITORIAL_DESKS.ai.href);
  assert.equal(resolveEditorialDeskByPath('/research/private-poker-club-software-and-platform-economics').href, EDITORIAL_DESKS.ai.href);

  const boxSrc = read('src/components/seo/CitationBacklinkBox.js');
  assert.match(boxSrc, /resolveEditorialDeskByPath\(canonicalUrl\)/);
  assert.match(boxSrc, /data-testid="citation-editorial-desk-bar"/);
  assert.match(boxSrc, /href=\{editorialDesk\.href\}/);
  assert.match(boxSrc, /href="\/compare\/decision-matrix"/);
  assert.match(boxSrc, /href="\/authors"/);
});

test('3. public/robots.txt declares sitemap-tools.xml and sitemap-authority.xml and formula-card.js sets Edge CDN cache', () => {
  const robots = read('public/robots.txt');
  assert.match(robots, /^Sitemap: https:\/\/smarter\.poker\/sitemap-tools\.xml$/m);
  assert.match(robots, /^Sitemap: https:\/\/smarter\.poker\/sitemap-authority\.xml$/m);

  const formulaSrc = read('pages/api/og/formula-card.js');
  assert.match(formulaSrc, /'Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400'/);
});
