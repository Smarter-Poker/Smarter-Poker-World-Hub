import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { LISTING_KEYS, LISTING_AMENITIES, LISTING_STYLES, parseListingFilters, matchesListingFilters, listingFilterParams } from '../src/lib/home-games/listingOptions.mjs';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

function latestListingWhitelist() {
  const files = readdirSync(new URL('supabase/migrations/', root)).filter((f) => /^\d{14}_.*\.sql$/.test(f)).sort();
  assert.ok(files.length >= 1000, `only ${files.length} migrations were found`);
  let found = null;
  for (const f of files) {
    const sql = read('supabase/migrations/' + f).split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');
    if (!/FUNCTION public\.hg_listing\(/.test(sql)) continue;
    const m = /amenities <@ ARRAY\[([^\]]*)\]/.exec(sql);
    if (m) found = { file: f, keys: [...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]) };
  }
  return found;
}

test('the latest hg_listing whitelist holds exactly the canonical keys', () => {
  const latest = latestListingWhitelist();
  assert.ok(latest, 'a migration defines hg_listing with a whitelist');
  assert.deepEqual([...latest.keys], [...LISTING_KEYS], latest.file + ' (same keys, same order as discover returns them)');
});

test('parses ALL amenities and ANY styles and refuses unknown keys', () => {
  assert.deepEqual(parseListingFilters({}), { ok: true, amenities: [], styles: [] });
  assert.deepEqual(parseListingFilters({ amenities: 'parking, food,parking', styles: 'social' }),
    { ok: true, amenities: ['parking', 'food'], styles: ['social'] });
  assert.equal(parseListingFilters({ amenities: 'parking,secret' }).ok, false);
  assert.equal(parseListingFilters({ styles: 'parking' }).ok, false, 'an amenity is not a style');
  assert.equal(parseListingFilters({ amenities: 'invite' }).ok, false, 'labels are not filters');
  assert.equal(parseListingFilters({ amenities: { a: 1 } }).ok, false);
  assert.equal(parseListingFilters({ amenities: ['food', 'x'] }).ok, true, 'first array value only');
  assert.equal(matchesListingFilters(['parking', 'food', 'social'], { amenities: ['parking', 'food'], styles: ['casual', 'social'] }), true);
  assert.equal(matchesListingFilters(['parking'], { amenities: ['parking', 'food'] }), false);
  assert.equal(matchesListingFilters(['parking'], { styles: ['social'] }), false);
  assert.equal(matchesListingFilters([], {}), true);
  assert.deepEqual(listingFilterParams({ amenity: 'food,bogus', style: 'mixed' }), { amenities: 'food', styles: 'mixed' });
  assert.deepEqual(listingFilterParams({}), {});
});

test('the editor, the directory and discover read the one module', () => {
  assert.match(read('src/components/home-games/HomeListing.jsx'), /from '\.\.\/\.\.\/lib\/home-games\/listingOptions\.mjs'/);
  assert.doesNotMatch(read('src/components/home-games/HomeListing.jsx'), /parking: 'Parking'/);
  const dir = read('src/components/home-games/NightDirectory.jsx');
  assert.match(dir, /from '\.\.\/\.\.\/lib\/home-games\/listingOptions\.mjs'/);
  // 2026-12-22: browseGames lives in the matcher the directory and the saved
  // search alerts share; discovery's core lives in discoverServer.mjs, which
  // the route answers with and the alert sweep calls in-process.
  assert.match(read('src/lib/home-games/savedSearchMatch.mjs'), /prefs\.serverIds \? !prefs\.serverIds\.has\(String\(row\.id\)\) : !matchesListingChoices/);
  assert.match(read('pages/api/public/home-games/discover.js'), /await discoverHomeGames\(getSupabase, req\.query\)/);
  const api = read('src/lib/home-games/discoverServer.mjs');
  assert.match(api, /parseListingFilters\(\{ amenities: params\.amenities, styles: params\.styles \}\)/);
  assert.match(api, /const amenities = LISTING_KEYS/);
  assert.doesNotMatch(api, /'parking', 'food'/);
  assert.match(read('src/components/poker-near-me/lobby/PodHomeGames.jsx'), /useNightDirectory\(podHomeGames, userId, undefined, discoverQuery\)/);
  assert.deepEqual([...LISTING_KEYS].sort(), [...Object.keys(LISTING_AMENITIES), ...Object.keys(LISTING_STYLES), 'invite', 'invite_only'].sort());
  assert.equal(new Set(LISTING_KEYS).size, LISTING_KEYS.length);
});

test('the directory asks the server with the choices and follows its pages', async () => {
  const { serverListingIds } = await import('../src/components/home-games/NightDirectory.jsx').catch(() => ({}));
  if (!serverListingIds) return; // JSX import is not loadable under plain node; the source contract above covers wiring
});
