/**
 * EVERY PUBLIC PAGE IS DISCOVERABLE
 *
 * Training game entry pages defaulted to noindex, and cash, GTO, ICM and MTT
 * trivia declared noindex with about 40 crawler words. A public tool that
 * refuses indexing cannot be found by search or cited by an answer engine.
 *
 * This law reads the sitewide discovery catalog. Every listed path must be
 * indexable in source, carry title, description, canonical and JSON-LD, sit
 * in the public hub catalog and both llms files, and render the public
 * discovery section.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SITEWIDE_DISCOVERY_PAGES,
  SITEWIDE_DISCOVERY_PATHS,
} from '../src/lib/seo/sitewideDiscoveryPages.mjs';
import {
  NOINDEX_HUB_ROUTES,
  PUBLIC_HUB_STATIC_ROUTES,
} from '../src/lib/seo/publicHubRoutes.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

function pageFileFor(route) {
  const rel = `pages${route}.js`;
  if (fs.existsSync(path.join(ROOT, rel))) return rel;
  const indexRel = `pages${route}/index.js`;
  if (fs.existsSync(path.join(ROOT, indexRel))) return indexRel;
  return null;
}

test('the discovery catalog names unique public paths with complete copy', () => {
  assert.equal(new Set(SITEWIDE_DISCOVERY_PATHS).size, SITEWIDE_DISCOVERY_PATHS.length);
  for (const page of SITEWIDE_DISCOVERY_PAGES) {
    assert.ok(page.title.length > 8 && page.title.length <= 60, `${page.path} title length`);
    assert.ok(page.description.length >= 110 && page.description.length <= 180, `${page.path} description length`);
    assert.ok(page.faqs.length >= 3, `${page.path} needs a FAQ`);
    assert.ok(page.facts.length >= 4, `${page.path} needs a facts block`);
    assert.doesNotMatch(page.title + page.description + page.lead, /[—]/, `${page.path} has an em dash`);
    assert.doesNotMatch(
      `${page.title} ${page.description} ${page.lead}`.toLowerCase(),
      /play chips|18\+|no real money|no real-money/,
      `${page.path} uses banned copy`,
    );
  }
});

test('every discovery path is a public catalog route and is not on the noindex allowlist', () => {
  const publicPaths = new Set(PUBLIC_HUB_STATIC_ROUTES.map((route) => route.path));
  for (const route of SITEWIDE_DISCOVERY_PATHS) {
    assert.ok(publicPaths.has(route), `${route} missing from PUBLIC_HUB_STATIC_ROUTES`);
    assert.ok(!NOINDEX_HUB_ROUTES.includes(route), `${route} is marked noindex`);
  }
});

test('every discovery page ships title, description, canonical, schema and public copy', () => {
  const entry = read('src/components/training/TrainingGameEntry.jsx');
  assert.match(entry, /\bindexable\s*=\s*true\b/);
  assert.match(entry, /PublicDiscoverySection/);
  assert.match(entry, /hubProductSchema/);

  for (const page of SITEWIDE_DISCOVERY_PAGES) {
    const file = pageFileFor(page.path);
    assert.ok(file, `${page.path} has no page file`);
    const src = read(file);
    if (page.kind === 'training') {
      assert.match(src, /TrainingGameEntry/, `${file} must use TrainingGameEntry`);
      assert.match(src, new RegExp(`canonical="${page.path}"`));
      assert.doesNotMatch(src, /noindex=\{true\}/);
    } else {
      assert.match(src, /SEOHead/);
      assert.match(src, /PublicDiscoverySection/);
      assert.match(src, /hubProductSchema/);
      assert.match(src, new RegExp(`canonical=\\{PATH\\}|canonical="${page.path}"`));
      assert.doesNotMatch(src, /noindex=\{true\}/);
    }
  }
});

test('sitemaps, llms files and IndexNow all name every discovery path', () => {
  const sitemap = read('pages/sitemap.xml.js');
  const catalog = read('src/lib/seo/publicHubRoutes.mjs');
  const llms = read('public/llms.txt');
  const full = read('public/llms-full.txt');
  const indexNow = read('scripts/indexnow-submit.mjs');
  const workflow = read('.github/workflows/indexnow-submit.yml');
  assert.match(indexNow, /urlsForSitewideDiscovery/);
  assert.match(workflow, /--sitewide/);
  for (const route of SITEWIDE_DISCOVERY_PATHS) {
    assert.ok(sitemap.includes(`path: '${route}'`) || catalog.includes(`path: '${route}'`), `${route} missing from sitemap sources`);
    assert.ok(llms.includes(`https://smarter.poker${route}`), `llms.txt missing ${route}`);
    assert.ok(full.includes(`https://smarter.poker${route}`), `llms-full.txt missing ${route}`);
  }
});

test('private saved posts and daily rewards stay noindex', () => {
  assert.match(read('pages/hub/saved-posts.js'), /noindex=\{true\}/);
  assert.match(read('pages/hub/daily-rewards/index.js'), /noindex, nofollow/);
  assert.match(read('pages/hub/daily-rewards/collection.js'), /noindex, nofollow/);
  assert.ok(NOINDEX_HUB_ROUTES.includes('/hub/saved-posts'));
  assert.ok(NOINDEX_HUB_ROUTES.includes('/hub/daily-rewards'));
  assert.match(read('pages/hub/toke-tracker/shift.js'), /noindex/);
});

test('the committed route inventory exists and names the discovery counts', () => {
  const inventory = read('docs/seo/route-inventory.md');
  assert.match(inventory, /Total Routes/);
  assert.match(inventory, /Indexable/);
  assert.match(inventory, /Intentionally Noindex/);
  assert.match(read('docs/seo/hardening.md'), /TrainingGameEntry/);
});
