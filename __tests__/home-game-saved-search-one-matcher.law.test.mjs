// LAW (2026-12-22): a saved Home Games search is matched by ONE module, on the
// screen and on the server, and it lives on the account.
//
// Why it broke: a saved search was stored in one browser's device storage, so
// no server process could know it existed. The page could only say "N New Or
// Updated Matches" when the player came back; the original ask was "notify me
// whenever a matching home game has an opening", and nothing ever notified
// anyone. The fix moved the searches to the account and added a server sweep.
// A sweep with its own copy of the discovery request, the filters or the
// fingerprint would drift from the page: the alert would announce games the
// list does not show, or stay silent about ones it does. This law fails on a
// second copy of any of them, on a second discovery implementation, and on a
// saved search going back to device storage.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import test from 'node:test';
import * as matcher from '../src/lib/home-games/savedSearchMatch.mjs';

const root = resolve(import.meta.dirname, '..');
// Eight independent assertions scan the same product. Read each file once
// per invocation, without carrying results across test runs or revisions.
const sourcesByPath = new Map();
function read(p) {
  if (!sourcesByPath.has(p)) sourcesByPath.set(p, readFileSync(join(root, p), 'utf8'));
  return sourcesByPath.get(p);
}
const MATCHER = 'src/lib/home-games/savedSearchMatch.mjs';
const PAGE = 'pages/hub/home-games.js';
const DIRECTORY = 'src/components/home-games/NightDirectory.jsx';
const SWEEP = 'src/lib/home-games/savedSearchAlerts.mjs';
const STORE = 'src/lib/home-games/savedSearchStore.mjs';
const ROUTE = 'pages/api/public/home-games/discover.js';
const CORE = 'src/lib/home-games/discoverServer.mjs';

function sources(dir, out = []) {
  for (const name of readdirSync(join(root, dir))) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const path = join(dir, name);
    if (statSync(join(root, path)).isDirectory()) sources(path, out);
    else if (/\.(?:mjs|js|jsx|ts|tsx)$/.test(name)) out.push(path);
  }
  return out;
}
const product = [...sources('src'), ...sources('pages')].map((p) => relative(root, join(root, p)));

test('the page, the directory and the sweep import the one matcher', () => {
  assert.match(read(PAGE), /import \{ coarsePoint, discoveryParams, directoryRow, uniqueGroups, directoryFilter, DISCOVERY_MAX_PAGES \} from '\.\.\/\.\.\/src\/lib\/home-games\/savedSearchMatch\.mjs';/);
  assert.match(read(PAGE), /new URLSearchParams\(discoveryParams\(\{ filters, search: searchQuery \}, userLocation, \{ keepRadius: manualOnly\(\) \}\)\)/);
  assert.match(read(PAGE), /uniqueRows\.map\(g => \(\{ \.\.\.directoryRow\(g\), detailUrl: homeGameUrl\(g\) \}\)\)/);
  assert.match(read(PAGE), /directoryFilter\(night\.matches\.map\(game => game\.row\),\s*\{ filters, search: searchQuery \}, userLocation\)/);
  assert.match(read(DIRECTORY), /import \{ listingFields, browseGames, matchFingerprints, sameSavedValue, alertBlocker, searchUsesLocation, SAVED_SEARCH_LIMIT, SAVED_SEARCH_NAME_MAX \} from '\.\.\/\.\.\/lib\/home-games\/savedSearchMatch\.mjs';/);
  assert.match(read(DIRECTORY), /const events = matchFingerprints\(rows\);/);
  assert.match(read(DIRECTORY), /saved\.find\(s => sameSavedValue\(s\.value, value\)\)/, 'never compared as text: jsonb does not keep key order');
  assert.match(read(DIRECTORY), /const matches = browseGames\(displayGames, current\?\.details \|\| \{\}, /);
  assert.match(read(SWEEP), /import \{ alertBlocker, discoveryParams, savedSearchMatches, freshOpenMatches, matchFingerprint, DISCOVERY_PAGE_SIZE \} from '\.\/savedSearchMatch\.mjs';/);
  assert.match(read(SWEEP), /readListedGroups\(db, discoveryParams\(value, location\), discover\)/);
  assert.match(read(SWEEP), /savedSearchMatches\(value, groups, \{ location, now \}\)/);
  assert.match(read(SWEEP), /freshOpenMatches\(rows, claim\.seen_marks\)/);
});

test('no second copy of the request, the filters or the fingerprint exists anywhere in the product', () => {
  const only = (pattern, what, allowed = [MATCHER]) => {
    const found = product.filter((p) => pattern.test(read(p)));
    assert.deepEqual(found.sort(), [...allowed].sort(), what);
  };
  only(/next_game_seats_left\s*>\s*0\s*\]\s*\.join\(/, 'the fingerprint is built in the matcher only');
  only(/function\s+(?:matchFingerprints?|savedSearchMatches|freshOpenMatches|discoveryParams|directoryFilter)\b/, 'the matcher functions are defined once');
  // directoryRow is an ordinary name (the World Hub menu search has a private
  // one for hub pages, added on main 2026-12-21), so the pin is on a second
  // adapter of Home Games discovery rows: a directoryRow in a file that reads
  // a discovery row's next_game_ fields.
  const adapters = product.filter((p) => /function\s+directoryRow\b/.test(read(p)) && /next_game_/.test(read(p)));
  assert.deepEqual(adapters, [MATCHER], 'the Home Games row adapter is defined once');
  only(/function\s+browseGames\b/, 'the night filters are defined once');
  only(/function\s+listingFields\b/, 'the listing fields are defined once');
  // 2026-12-30: the place parser and the buy-in rule are what search and alerts agree on.
  only(/function\s+buyinFits\b/, 'the buy-in rule is defined once');
  only(/function\s+parsePlace\b/, 'a typed place is read once', ['src/lib/home-games/locationUtils.js']);
  // The request the Home Games directory sends is built in one place: no file
  // sets radius_miles from a saved search's filters on its own.
  only(/radius_miles[^\n]*filters\.radius|filters\.radius[^\n]*radius_miles/, 'the radius request is built once');
});

test('the matcher is pure: no network, no storage, no database, no clock of its own', () => {
  const src = read(MATCHER).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(src, /\bfetch\b|localStorage|sessionStorage|supabase|\.rpc\(|process\.env|\bwindow\b|\bdocument\b/);
  // 2026-12-30: reading a typed place and a named night are pure modules shared with discovery and the travel form.
  const pure = ['./amenityFilters.mjs', './locationUtils.js', './playerSchedule.mjs', './travelSearch.mjs'];
  assert.deepEqual([...src.matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]).sort(), pure);
  for (const file of ['src/lib/home-games/locationUtils.js', 'src/lib/home-games/travelSearch.mjs']) {
    assert.doesNotMatch(read(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''), /\bfetch\b|localStorage|sessionStorage|supabase|\.rpc\(|process\.env|\bwindow\b|\bdocument\b/, file);
  }
  // Every exported function is deterministic for its arguments.
  const groups = [{ id: 'a', slug: 'a', next_game_date: '2027-01-08', next_game_time: '19:00:00', next_game_seats_left: 2, state: 'IL' }];
  const value = { search: '', sortBy: 'default', prefs: {}, filters: { radius: 'Any', gameType: 'all', format: 'all', selectedState: 'IL' } };
  assert.deepEqual(matcher.matchFingerprints(matcher.savedSearchMatches(value, groups, { now: 1 })), matcher.matchFingerprints(matcher.savedSearchMatches(value, groups, { now: 1 })));
});

test('discovery is decided in one place, and the server never calls its own endpoint', () => {
  const route = read(ROUTE);
  assert.match(route, /import \{ discoverHomeGames \} from '\.\.\/\.\.\/\.\.\/\.\.\/src\/lib\/home-games\/discoverServer\.mjs';/);
  assert.match(route, /const result = await discoverHomeGames\(getSupabase, req\.query\);\s*if \(result\.status !== 200 \|\| !result\.body\.groups\.length\) return res\.status\(result\.status\)\.json\(result\.body\);/);
  // 2026-12-30: after the listing decision the route may only leave out hosts on
  // either side of a block with the viewer, by the rule the alert sweep uses too.
  assert.match(route, /const visible = await withoutBlockedHosts\(db, await optionalViewerId\(req, db\), result\.body\.groups\);/);
  assert.match(read(SWEEP), /const groups = await withoutBlockedHosts\(db, claim\.owner_id, listed\.groups\);/);
  assert.doesNotMatch(route, /\.from\(|jitterCoord|inactivity_hidden_sent_at/, 'the route holds no discovery rule of its own');
  const core = read(CORE);
  for (const rule of [/\.eq\('is_active', true\)/, /\.eq\('is_private', false\)/, /\.is\('inactivity_hidden_sent_at', null\)/, /function jitterCoord\(/,
    /readVerifiedHosts\(supabase, groupIds\)/, /addPublicHomeGameSeatCounts\(supabase, /, /matchesListingFilters\(g\.amenities, listingFilter\)/,
    /if \(homeListingHidden\(p\)\) unlistedGroups\.add/]) assert.match(core, rule);
  assert.match(read('src/lib/home-games/publicVenueProjection.mjs'), /page\?\.is_public !== true \|\| page\.home_listing\?\.paused === true/);
  const sweep = read(SWEEP);
  assert.doesNotMatch(sweep, /\bfetch\s*\(|https?:\/\/|\/api\/public\/home-games/, 'in-process only');
  assert.doesNotMatch(sweep, /\.from\('commander_home|\.from\('social_pages/, 'the sweep reads listings only through discovery');
  // What a player is told is decided by the database: the sweep sends ids and fingerprints.
  assert.match(sweep, /\.map\(row => \(\{ group: row\.id, fp: matchFingerprint\(row\) \}\)\)/);
  assert.doesNotMatch(sweep, /notifications|title|message|address|latitude|longitude|display_name/i);
});

test('saved searches live on the account: the device key is read once, to move them', () => {
  const holders = product.filter((p) => /pnm\.home\.saved/.test(read(p)));
  assert.deepEqual(holders, [STORE], 'only the one-time import names the old device key');
  const directory = read(DIRECTORY);
  assert.doesNotMatch(directory, /localStorage\.(?:setItem|getItem)/, 'the screen keeps nothing on the device');
  assert.doesNotMatch(directory, /Stay On This Device|On This Device\./, 'the copy no longer says searches stay on the device');
  assert.match(directory, /Searches Are Saved To Your Account And Follow You To Every Device\./);
  assert.match(directory, /importDeviceSearches\(supabase, localStorage, userId\)/);
  const store = read(STORE);
  assert.match(store, /storage\.removeItem\(key\)/, 'the device copy is removed after the account confirmed');
  assert.doesNotMatch(store, /storage\.setItem|localStorage\.setItem/, 'nothing is ever written back to the device');
  // Identity is the session: no function takes a user id from the caller.
  assert.doesNotMatch(store, /p_user|user_id/);
  for (const rpc of ['hg_my_saved_searches', 'hg_save_search', 'hg_remove_saved_search', 'hg_mark_saved_search_seen', 'hg_set_saved_search_alerts', 'hg_import_saved_searches'])
    assert.ok(store.includes(`'${rpc}'`), rpc);
  // No product code reads the relation directly; it is reachable only through its functions.
  assert.deepEqual(product.filter((p) => /from\(['"]hg_saved_searches['"]\)/.test(read(p))), []);
});

test('the opt-in says what is stored at the moment it is stored', () => {
  const directory = read(DIRECTORY);
  assert.match(directory, /role="switch" checked=\{s\.alerts\}/);
  assert.match(directory, /<span>Alert Me About New Matches<\/span>/);
  // A radius search asks first; nothing is sent until the player presses the button under the notice.
  assert.match(directory, /if \(searchUsesLocation\(search\.value\)\) \{ setNote\(''\); setAsking\(search\.id\); return; \}/);
  assert.match(directory, /An Approximate Location, Rounded To About One Mile, Will Be Stored With This Search\. It Is Deleted When You Turn Alerts Off Or Remove The Search\./);
  assert.match(directory, /Store Approximate Location And Alert Me/);
  assert.match(directory, /A State Or City Search Can Be Alerted Without Location\./);
  assert.match(directory, /pausedMessage\('saved_search_alerts'\)/);
  // The store sends a location only when turning alerts ON for a radius search, and only the coarse point.
  assert.match(read(STORE), /const point = on && searchUsesLocation\(search\?\.value\) \? coarsePoint\(location\) : null;/);
});

test('the database keeps only a coarse point, only with alerts, and announces only public facts', () => {
  const files = readdirSync(join(root, 'supabase/migrations'));
  const schema = read('supabase/migrations/' + files.find((f) => f.endsWith('_home_game_saved_searches_schema.sql')));
  const functions = read('supabase/migrations/' + files.find((f) => f.endsWith('_home_game_saved_search_alerts.sql')));
  assert.match(schema, /near_lat numeric\(5,2\)/);
  assert.match(schema, /near_lng numeric\(6,2\)/);
  assert.match(schema, /CONSTRAINT hg_saved_searches_point_needs_alerts CHECK \(alerts OR near_lat IS NULL\)/);
  assert.match(schema, /user_id uuid NOT NULL REFERENCES auth\.users\(id\) ON DELETE CASCADE/);
  assert.match(schema, /REVOKE ALL ON TABLE public\.hg_saved_searches FROM PUBLIC, anon, authenticated, service_role;/);
  const finish = functions.slice(functions.indexOf('CREATE FUNCTION public.hg_finish_saved_search_alert'), functions.indexOf('REVOKE ALL ON FUNCTION public.hg_finish_saved_search_alert'));
  assert.match(finish, /'New Match For Your Saved Search'/);
  assert.doesNotMatch(finish, /address|latitude|longitude|near_lat|near_lng|display_name|location_notes/i, 'no address, coordinate or name can enter the alert');
  assert.match(finish, /jsonb_build_object\('alert_kind', 'saved_search', 'saved_search', s\.id, 'count', n_,/);
  assert.doesNotMatch(finish, /'group_id'|'game_id'/, 'no group_id or game_id: the membership rules must not see a non-member alert');
  // The list the browser reads never carries the point.
  const list = functions.slice(functions.indexOf('CREATE FUNCTION smarter_private.hg_saved_search_list'), functions.indexOf('REVOKE ALL ON FUNCTION smarter_private.hg_saved_search_list'));
  assert.match(list, /'hasLocation', s\.near_lat IS NOT NULL/);
  assert.doesNotMatch(list.replace("'hasLocation', s.near_lat IS NOT NULL", ''), /near_lat|near_lng/);
});
