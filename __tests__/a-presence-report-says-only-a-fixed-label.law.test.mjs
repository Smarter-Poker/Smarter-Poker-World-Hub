// A PRESENCE REPORT SAYS ONLY A FIXED LABEL, FROM THE WINDOW BEING LOOKED AT
// (2026-12-31). Run: node --test __tests__/a-presence-report-says-only-a-fixed-label.law.test.mjs
//
// The World Hub tells Club Arena's Player Management where a signed-in member
// is. Four things must stay true, and each one has a way it breaks quietly:
//   1. The rules never ride the first paint. pages/_app.js has a ceiling on
//      its static local modules; the rules are loaded by a dynamic import
//      inside the hook.
//   2. A label is chosen from a fixed table of real static routes. A dynamic
//      segment (a name, an id, a slug) is never a key and never a label.
//   3. Active Status off sends nothing, whatever else changed.
//   4. The reporter works against the two-argument writer and the
//      five-argument one: extras only when they say something, one short
//      retry on "function not found".
// The first version (#5376) also let every visible window report, so two
// windows side by side overwrote each other; the focus rule is pinned too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
  DETAIL_LABEL_PATTERN,
  DETAILS,
  FOCUS_KEY,
  FOCUS_STALE_MS,
  FUNCTION_NOT_FOUND,
  IDLE_AFTER_MS,
  PAGE_LABEL_PATTERN,
  PAGES,
  createLocationReporter,
  createLocationSender,
  hubLocation,
  windowMayReport,
} from '../src/lib/presenceLocation.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const exists = (path) => existsSync(new URL(`../${path}`, import.meta.url));
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

test('the rules are never a static import of the app shell or of the hook', () => {
  const app = read('pages/_app.js');
  assert.doesNotMatch(stripComments(app), /presenceLocation/, 'pages/_app.js loads the rules module nowhere');
  assert.match(app, /^import usePresenceHeartbeat from '..\/src\/hooks\/usePresenceHeartbeat';$/m);
  const hook = stripComments(read('src/hooks/usePresenceHeartbeat.js'));
  assert.doesNotMatch(hook, /^\s*import\s[^;(]*presenceLocation/m, 'no static import in the hook');
  assert.doesNotMatch(hook, /from\s+['"][^'"]*presenceLocation/, 'no static import in the hook');
  assert.equal((hook.match(/import\('..\/lib\/presenceLocation\.mjs'\)/g) || []).length, 1, 'one dynamic import');
});

test('every detail is keyed by a real static route and is a label the database accepts', () => {
  for (const [route, label, exact] of DETAILS) {
    assert.match(route, /^\/hub(\/[a-z0-9-]+)+$/, `${route} is a plain static address`);
    assert.ok(exists(`pages${route}.js`) || exists(`pages${route}`), `${route} is not a page in this repository`);
    assert.match(label, DETAIL_LABEL_PATTERN, `${route} -> ${label}`);
    assert.ok(exact === undefined || exact === true);
  }
  for (const [, , page] of PAGES) assert.match(page, PAGE_LABEL_PATTERN);
});

test('no label contains a dynamic route segment', () => {
  const source = stripComments(read('src/lib/presenceLocation.mjs'));
  const finder = source.slice(source.indexOf('function detailOf'), source.indexOf('export function isIdle'));
  assert.ok(finder.length > 100);
  // The label is read from the table. Nothing cuts the address into a label.
  assert.doesNotMatch(finder, /\.(split\('\/'\)|slice|substring|substr|match|exec|at)\(/);
  assert.doesNotMatch(finder, /decodeURI|toUpperCase|replace\((?!\/\\\/\+\$\/)/);
  const marker = 'Zq7xDynamicSegment';
  const prefixes = new Set(['/hub', '']);
  for (const [route] of DETAILS) {
    const parts = route.split('/');
    for (let i = 2; i <= parts.length; i += 1) prefixes.add(parts.slice(0, i).join('/'));
  }
  for (const prefix of prefixes) {
    for (const path of [`${prefix}/${marker}`, `${prefix}/${marker}/more`, `${prefix}?x=${marker}`, `${prefix}#${marker}`]) {
      const { area, page, detail } = hubLocation(path);
      assert.ok(!`${area}|${page}|${detail}`.includes(marker), path);
      assert.match(page, PAGE_LABEL_PATTERN);
      if (detail !== null) assert.match(detail, DETAIL_LABEL_PATTERN);
    }
  }
});

test('nothing is sent while Active Status is off', async () => {
  let sent = 0;
  const report = createLocationReporter({
    send: async () => { sent += 1; return { error: null }; },
    activeStatus: () => false,
  });
  for (const path of ['/hub', '/hub/trivia/pvp', '/hub/messenger']) {
    assert.equal(await report('u', path), false);
    assert.equal(await report('u', path, { idle: true }), false);
  }
  assert.equal(sent, 0);
  const hook = read('src/hooks/usePresenceHeartbeat.js');
  assert.match(hook, /activeStatus: \(\) => activeStatusEnabled\(storage\(\)\)/, 'the hook reads the device switch on every report');
});

test('the short-form fallback exists and the hook sends through it', async () => {
  const calls = [];
  const send = createLocationSender(async (args) => {
    calls.push(Object.keys(args).join(','));
    return Object.keys(args).length > 2 ? { error: { code: FUNCTION_NOT_FOUND } } : { error: null };
  });
  assert.deepEqual(await send('World Hub', 'Trivia', '1v1 Match', true), { error: null });
  await send('World Hub', 'Trivia', '1v1 Match', true);
  assert.deepEqual(calls, ['p_area,p_page,p_detail,p_idle', 'p_area,p_page', 'p_area,p_page']);
  assert.equal(FUNCTION_NOT_FOUND, 'PGRST202');
  const hook = stripComments(read('src/hooks/usePresenceHeartbeat.js'));
  assert.match(hook, /rules\.createLocationSender\(\(args\) =>\s*Promise\.resolve\(supabase\.rpc\('fn_report_presence_location', args\)\)\s*\)/);
  assert.deepEqual(
    [...hook.matchAll(/\.rpc\('([a-z_]+)'/g)].map((m) => m[1]).sort(),
    ['fn_report_presence_location', 'fn_update_presence'],
    'the hook calls these two functions and no other'
  );
  assert.doesNotMatch(read('src/lib/presenceLocation.mjs'), /p_table_id:/, 'the World Hub names no table');
});

test('only the window being looked at reports, with the key Club Arena shares', () => {
  assert.equal(FOCUS_KEY, 'sp-presence-location-focus');
  assert.equal(FOCUS_STALE_MS, 5 * 60_000);
  assert.equal(IDLE_AFTER_MS, 3 * 60_000);
  assert.equal(windowMayReport({ id: 'other', at: 1_000 }, 'me', 2_000), false);
  assert.equal(windowMayReport({ id: 'me', at: 1_000 }, 'me', 2_000), true);
  const hook = stripComments(read('src/hooks/usePresenceHeartbeat.js'));
  assert.match(hook, /mayReport: \(\) => rules\.windowMayReport\(rules\.readFocus\(storage\(\)\), windowId, Date\.now\(\)\)/);
  assert.match(hook, /if \(stopped \|\| !report \|\| !visible\(\)\) return;/, 'a hidden document never reports');
  assert.match(hook, /const LISTEN = \{ passive: true, capture: true \};/);
  assert.match(hook, /INPUTS\.forEach\(\(type\) => window\.addEventListener\(type, onInput, LISTEN\)\);/);
  assert.match(hook, /INPUTS\.forEach\(\(type\) => window\.removeEventListener\(type, onInput, LISTEN\)\);/);
  assert.match(hook, /window\.removeEventListener\('focus', onFocus\);/);
  assert.match(hook, /document\.removeEventListener\('visibilitychange', onVisibility\);/);
});
