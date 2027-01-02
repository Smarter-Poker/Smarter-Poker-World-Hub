/**
 * AN INTERNAL LINK REACHES A PAGE (live SEO contract, 2026-11-28).
 *
 * `scripts/ci/check-live-seo-contract.mjs` crawled production after #3264
 * and found three internal links that did not land on a page:
 *   - the Training footer's "Play" pointed at /hub/training/play-mode, a
 *     redirect shim, so every visit and every crawler paid a 307 hop;
 *   - rules pages printed a /glossary/<slug> chip for every relatedTerms
 *     entry, including terms the glossary never defined (club-arena,
 *     side-pot, all-in, push-fold), each a 404;
 *   - series pages linked /hub/poker-near-me/in/<state> even when the
 *     directory lists no rooms there, which that page answers with 404.
 * Each is fixed where the link is made. These pins keep the cause from
 * coming back, not just the three URLs.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { readGlossaryTerms, glossaryLinksFor } from '../src/lib/learn/glossaryLinks.js';

const ROOT = process.cwd();
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

function pageFileFor(pathname) {
  const base = path.join(ROOT, 'pages', pathname.replace(/^\//, ''));
  for (const candidate of [`${base}.js`, `${base}.jsx`, `${base}.tsx`, path.join(base, 'index.js'), path.join(base, 'index.jsx')]) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

// The one recorded exception: /hub/marketplace is the Marketplace world's own
// address. next.config.js answers it with a permanent 308 to /hub/diamond-store
// and the footer route matrix requires the physical page (see the comment at
// the top of pages/hub/marketplace.js). It is a world address, not a shim a
// menu item was pointed at by mistake.
const WORLD_ADDRESS_REDIRECTS = new Set(['/hub/marketplace']);

test('no World footer or menu item points at a page that only redirects', () => {
  const nav = JSON.parse(read('src/config/world-footer-navigation.json'));
  const hrefs = [];
  const walk = (node) => {
    if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === 'object') {
      if (typeof node.href === 'string') hrefs.push(node.href);
      Object.values(node).forEach(walk);
    }
  };
  walk(nav);
  assert.ok(hrefs.length > 20, 'the footer navigation was read');
  for (const href of hrefs) {
    if (!href.startsWith('/')) continue;
    if (WORLD_ADDRESS_REDIRECTS.has(href.split(/[?#]/)[0])) continue;
    const file = pageFileFor(href.split(/[?#]/)[0]);
    if (!file) continue;
    const src = fs.readFileSync(file, 'utf8');
    const redirectShim = /redirect:\s*\{/.test(src) && /return null;\s*\}\s*$/.test(src.trim());
    assert.ok(!redirectShim, `${href} is a redirect shim (${path.relative(ROOT, file)}); link to its destination instead`);
  }
});

test('a rules page links only the glossary terms that have a page', () => {
  const page = read('pages/rules/[slug].js');
  assert.match(page, /glossaryLinksFor\(rule\.relatedTerms, readGlossaryTerms\(\)\)/);
  assert.doesNotMatch(page, /rule\.relatedTerms \|\| \[\]\)\.map/, 'relatedTerms is never rendered unfiltered');
  // The resolver itself drops a term the glossary does not define.
  const terms = readGlossaryTerms();
  if (terms.size) {
    assert.deepEqual(glossaryLinksFor(['club-arena-not-a-term', [...terms.keys()][0]], terms).map((t) => t.slug), [[...terms.keys()][0]]);
  }
});

test('a series page links its state directory only when that directory has rooms', () => {
  const page = read('pages/hub/series/[id].js');
  assert.match(page, /async function stateDirectoryPathFor\(state\)/);
  assert.match(page, /return pokerRoomsPathFor\(state\);/);
  assert.match(page, /seoSeries\.stateDirectoryPath = await stateDirectoryPathFor\(seoSeries\.state\)/);
  assert.doesNotMatch(page, /poker-near-me\/in\/\$\{stateCode\}/, 'no link built from the bare state code');
  assert.match(page, /<a href=\{stateDirectoryPath\}>/);
});

test('a page about a town links its poker rooms page only when that page has rooms', async () => {
  const require = createRequire(import.meta.url);
  const ts = require('typescript');
  const rooms = [
    { id: 1, name: 'Room One', city: 'St. Augustine', state: 'FL' },
    { id: 2, name: 'Room Two', city: 'Hammond', state: 'IN', latitude: 41.69, longitude: -87.51 },
  ];
  let down = false;
  const modules = {
    '../home-games/locationUtils': await import('../src/lib/home-games/locationUtils.js'),
    '../supabaseServerClient': { createClient: () => ({}) },
    './venueDirectoryServer': {
      fetchVenueDirectoryResilient: async ({ params }) => {
        if (down) throw new Error('down');
        return { data: rooms.filter((room) => !params.state || room.state === params.state) };
      },
    },
    '../../../data/poker-venue-directory-snapshot.json': { default: { venues: [] } },
    './hostedVenueImage.mjs': await import('../src/lib/poker-near-me/hostedVenueImage.mjs'),
    '../seo/majorMetroPages.mjs': await import('../src/lib/seo/majorMetroPages.mjs'),
    './nearbyRooms.mjs': await import('../src/lib/poker-near-me/nearbyRooms.mjs'),
  };
  const load = () => {
    const module = { exports: {} };
    const code = ts.transpileModule(read('src/lib/poker-near-me/locationPages.js'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    new Function('require', 'module', 'exports', code)((name) => modules[name] ?? assert.fail(name), module, module.exports);
    return module.exports.pokerRoomsPathFor;
  };
  const path = load();
  assert.equal(await path('FL', 'st-augustine'), '/hub/poker-near-me/in/fl/st-augustine');
  assert.equal(await path('FL'), '/hub/poker-near-me/in/fl');
  assert.equal(await path('IL', 'chicago'), '/hub/poker-near-me/in/il/chicago', 'a big city with rooms around it has a page');
  assert.equal(await path('CO', 'denver'), null, 'and has none when nothing is near it');
  assert.equal(await path('FL', 'miami'), null, 'a town with no room has no page');
  assert.equal(await path('SC'), null, 'nor has a state');
  assert.equal(await path('??', 'x'), null);
  down = true;
  assert.equal(await load()('FL'), null, 'nobody can say, so no link');
  for (const file of ['pages/hub/home-games/in/[state]/index.js', 'pages/hub/home-games/in/[state]/[city].js']) {
    assert.match(read(file), /\{roomsHref && \(\s*<Link\s+href=\{roomsHref\}/);
    assert.doesNotMatch(read(file), /poker-near-me\/in\/\$\{/, `${file} builds no rooms address of its own`);
  }
});

test('the series breadcrumb names the state only when its directory has rooms', async () => {
  const { seriesSchema } = await import('../src/lib/poker-near-me/seriesSeo.mjs');
  const crumbs = (series) => seriesSchema(series)
    .find((node) => node['@type'] === 'BreadcrumbList')
    .itemListElement.map((item) => item.item);
  const base = { id: 'test-1', name: 'Fall Classic', state: 'MO', city: 'St. Louis' };
  assert.ok(!crumbs(base).some((url) => url.includes('/poker-near-me/in/')), 'no state crumb without a confirmed directory');
  assert.ok(!crumbs({ ...base, stateDirectoryPath: null }).some((url) => url.includes('/poker-near-me/in/')));
  assert.ok(crumbs({ ...base, state: 'NV', stateDirectoryPath: '/hub/poker-near-me/in/nv' }).includes('https://smarter.poker/hub/poker-near-me/in/nv'));
});
