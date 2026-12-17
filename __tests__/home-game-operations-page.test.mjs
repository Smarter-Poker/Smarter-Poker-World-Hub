// The staff Home Game Operations page (2026-12-17). The figures existed but
// were reachable only through a button on an unrelated report. These tests
// pin the page, its admin-only data source, and that it shows counts only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { OPERATIONS_SECTIONS, attentionCount, figureText } from '../src/lib/home-games/operationsReport.mjs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const page = read('pages/hub/admin/home-game-operations.js');
const api = read('pages/api/admin/pnm-search-gaps.js');

test('every figure on the page is one the old embedded report showed, exactly once', () => {
  const legacy = read('pages/hub/admin/pnm-search-gaps.js');
  const keys = OPERATIONS_SECTIONS.flatMap((section) => section.figures.map(([key]) => key));
  assert.equal(new Set(keys).size, keys.length, 'no figure is listed twice');
  for (const key of keys) assert.match(legacy, new RegExp(`\\b${key}:'`), `${key} is a figure the route returns`);
  const legacyKeys = [...legacy.slice(legacy.indexOf('Object.entries({'), legacy.indexOf('}).map(([key,label])')).matchAll(/(\w+):'/g)].map((m) => m[1]);
  assert.deepEqual([...keys].sort(), [...legacyKeys].sort(), 'the page drops no figure');
});

test('a figure the report did not return reads Unavailable, never zero', () => {
  assert.equal(figureText({ cameras: 0 }, 'cameras'), '0');
  assert.equal(figureText({ cameras: 3 }, 'cameras'), '3');
  for (const report of [{}, null, { cameras: null }, { cameras: 'x' }, { cameras: NaN }]) {
    assert.equal(figureText(report, 'cameras'), 'Unavailable');
  }
});

test('only failure and support figures count toward attention', () => {
  assert.equal(attentionCount({ failedPush: 2, claimErrors: 1, support: 3, reports: 1, today: 50, memberships: 900 }), 7);
  assert.equal(attentionCount({ today: 9 }), 0);
  assert.equal(attentionCount(null), 0);
});

test('the page reads the admin route with the session token and keeps nothing after a sign-out', () => {
  assert.match(page, /fetch\('\/api\/admin\/pnm-search-gaps\?home=1'/);
  assert.match(page, /Authorization: `Bearer \$\{token\}`/);
  assert.match(page, /cache: 'no-store'/);
  assert.match(page, /token !== readLocalAccessToken\(\)/);
  assert.match(page, /addEventListener\('storage'/);
  assert.match(page, /noindex, nofollow/);
  assert.match(api, /await authorize[^]*?return;[^]*?adm\.rpc\('hg_desk_ops'\)/, 'the route authorizes before it reads');
  assert.match(api, /withAdminSecondFactor\(handler/);
});

test('the page shows counts only', () => {
  for (const field of ['email', 'phone_number', 'address', 'display_name', 'full_name', 'latitude', 'longitude']) {
    assert.doesNotMatch(page, new RegExp(`\\b${field}\\b`), `${field} is never rendered`);
  }
  assert.doesNotMatch(page, /\p{Extended_Pictographic}/u, 'no emoji');
  assert.doesNotMatch(page, /\u2014/, 'no em dash');
});

test('the page is reachable: it has the shared header and a link from the search gaps report', () => {
  assert.match(read('pages/_app.js'), /'\/hub\/admin\/home-game-operations',/);
  assert.match(read('pages/hub/admin/pnm-search-gaps.js'), /href="\/hub\/admin\/home-game-operations"/);
});
