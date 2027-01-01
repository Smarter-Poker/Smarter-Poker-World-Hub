// LAW (2027-01-01): a page links to a town's Home Games page only when that town has one.
//
// /hub/home-games/in/<state>/<town> is a 404 until something is listed there. The Midway Club is
// private, so it is in no directory, and its page linked to Oak Lawn anyway.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { homeGameTownListed } from '../src/lib/home-games/publicScheduleServer.mjs';
import { cityTitleToSlug, stateCodeToSlug } from '../src/lib/home-games/locationUtils.js';

const at = (path) => new URL('../' + path, import.meta.url);
const read = (path) => readFileSync(at(path), 'utf8');

/** Answers the filters the town lookup uses; a table that is an Error refuses. */
function database(tables) {
  return { from(table) {
    let rows = tables[table] || [];
    const q = {
      eq(key, value) { if (!(rows instanceof Error) && !key.includes('.')) rows = rows.filter((row) => row[key] === value); return q; },
      in(key, values) { if (!(rows instanceof Error)) rows = rows.filter((row) => values.map(String).includes(String(row[key]))); return q; },
      then: (done) => done(rows instanceof Error ? { data: null, error: rows } : { data: rows, error: null }),
    };
    for (const name of ['select', 'not', 'order', 'range', 'or', 'gt']) q[name] = () => q;
    return q;
  } };
}
const room = (over) => ({ id: 'p1', slug: 'the-midway-club', page_type: 'home_game', is_public: true, location_state: 'IL', location_city: 'Oak Lawn', linked_entity_id: 'g1', ...over });
const group = (over) => ({ id: 'g1', is_active: true, is_private: false, inactivity_hidden_sent_at: null, ...over });
const listed = (tables) => homeGameTownListed(database(tables), 'IL', 'Oak Lawn');

test('a town is listed for an open room or a public game in it, and for nothing else', async () => {
  assert.equal(await listed({ social_pages: [room()], commander_home_groups: [group()] }), true);
  assert.equal(await listed({ social_pages: [room()], commander_home_groups: [group({ is_private: true })] }), false, 'the Midway Club');
  assert.equal(await listed({ social_pages: [room()], commander_home_groups: [group({ inactivity_hidden_sent_at: '2026-12-01' })] }), false);
  assert.equal(await listed({ social_pages: [room({ page_type: 'club' })], commander_home_groups: [group()] }), false);
  assert.equal(await listed({ social_pages: [room({ location_city: 'Chicago' })], commander_home_groups: [group()] }), false);
  const night = { id: 'n1', state: 'IL', city: 'Oak Lawn', status: 'published' };
  assert.equal(await listed({ pnm_game_imports: [night] }), true);
  assert.equal(await listed({ pnm_game_imports: [{ ...night, city: 'Worth' }] }), false);
  assert.equal(await homeGameTownListed(database({}), 'Ontario', 'Toronto'), false);
  await assert.rejects(listed({ social_pages: Error('down') }), /down/, 'not knowing is not a no');
});

test('the room page links its town only on a yes, and no state page outside the United States', () => {
  const body = /function placeBreadcrumbs\([\s\S]*?\n}\n/.exec(read('pages/hub/home-games/[slug].js'))?.[0];
  assert.ok(body, 'the room page builds its place links in placeBreadcrumbs');
  const links = (page) => new Function('stateCodeToSlug', 'cityTitleToSlug', body + 'return placeBreadcrumbs;')(stateCodeToSlug, cityTitleToSlug)(page).map((crumb) => crumb.href);
  const midway = { state: 'IL', city: 'Oak Lawn' };
  assert.deepEqual(links({ ...midway, city_listed: false }), ['/hub/home-games/in/il']);
  assert.deepEqual(links(midway), ['/hub/home-games/in/il'], 'an answer that does not say is not a yes');
  assert.deepEqual(links({ ...midway, city_listed: true }), ['/hub/home-games/in/il', '/hub/home-games/in/il/oak-lawn']);
  assert.deepEqual(links({ state: 'Ontario', city: 'Toronto', city_listed: true }), []);
  const api = read('pages/api/public/home-games/[slug].js');
  assert.equal(api.match(/city_listed: cityListed/g)?.length, 2, 'the open answer and the private one both say');
});

test('the sitemaps leave out the town of a club page, which the town page does not list', () => {
  for (const file of ['pages/sitemap.xml.js', 'src/lib/seo/sitemapBuilders.mjs']) {
    assert.match(read(file), /if \(row\.slug && row\.page_type !== 'home_game'\) continue;/, file);
    assert.match(read(file), /select\('slug, page_type, location_state/, file);
  }
});

test('nothing else builds a town address', () => {
  const walk = (path) => (statSync(at(path)).isDirectory() ? readdirSync(at(path)).flatMap((name) => walk(path + '/' + name)) : [path]);
  const builds = ['pages', 'src'].flatMap(walk).filter((file) => /\.(?:jsx?|mjs|tsx?)$/.test(file))
    .filter((file) => /\/hub\/home-games\/in\/\$\{[^}]+\}+\/\$\{/.test(read(file))).sort();
  // Each of these writes the address of a town it has just read a listing for, or is the town page itself.
  assert.deepEqual(builds, ['pages/hub/home-games/[slug].js', 'pages/hub/home-games/in/[state]/[city].js', 'pages/hub/home-games/in/[state]/index.js',
    'pages/sitemap.xml.js', 'src/lib/home-games/locationUtils.js', 'src/lib/seo/sitemapBuilders.mjs'],
  'ask homeGameTownListed before linking to a town');
});
