/**
 * Seen on a real iPhone on 2027-01-01: the daily reward came back seconds after it was
 * closed and took a tap meant for the page under it; a room logo was a thin line in a dark
 * square; a tournament was named after its own time and price; and our own tests were
 * counted as players.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { dismissReward, rewardDismissed } from '../src/lib/rewards/passportMember.mjs';
import { groupVenueDailyTournamentRows, plainTournamentName, scheduleCountLine } from '../src/lib/poker-near-me/dailyTournamentData.mjs';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const require = createRequire(import.meta.url);
const React = require('react');
const { act, create } = require('react-test-renderer');
const ts = require('typescript');

function component(file, stubs = {}) {
  const code = ts.transpileModule(read(file), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 } }).outputText;
  const mod = { exports: {} };
  vm.runInThisContext(`(function(module, exports, require){${code}\n})`)(mod, mod.exports, (name) => stubs[name] ?? (name.endsWith('.css') ? { __esModule: true, default: {} } : require(name)));
  return mod.exports;
}

test('a reward closed once stays closed until tomorrow, after a restart too', () => {
  const store = new Map();
  globalThis.window = { localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) } };
  try {
    assert.equal(rewardDismissed('me', '2027-01-01'), false);
    dismissReward('me', '2027-01-01');
    assert.equal(rewardDismissed('me', '2027-01-01'), true);
    assert.equal(rewardDismissed('me', '2027-01-02'), false, 'a new day is a new reward');
    assert.equal(rewardDismissed('other', '2027-01-01'), false);
  } finally { delete globalThis.window; }
  const visit = read('src/components/rewards/PassportVisit.jsx');
  assert.match(visit, /!rewardDismissed\(user\.id, date\)/);
  assert.match(visit, /dismissReward\(club\.id\);\s*setClub\(null\)/);
});

test('a tap already on its way to the page does not press a reward that just slid in', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const timers = [];
  globalThis.window = { setTimeout: (run, ms) => { timers.push([run, ms]); return 1; }, clearTimeout: () => {} };
  try {
    const Pop = component('src/components/rewards/RewardPop.jsx').default;
    let view;
    await act(async () => { view = create(React.createElement(Pop, { label: 'x', place: 'dock' }, 'Claim')); });
    let stopped = 0;
    const event = { preventDefault: () => { stopped += 1; }, stopPropagation: () => { stopped += 1; } };
    view.root.findByType('aside').props.onClickCapture(event);
    assert.equal(stopped, 2);
    assert.ok(timers[0][1] >= 500 && timers[0][1] <= 1000);
    await act(async () => { timers[0][0](); });
    assert.equal(view.root.findByType('aside').props.onClickCapture, undefined, 'and then it works');
  } finally { delete globalThis.window; }
});

test('a room logo is the whole frame', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const plates = component('src/components/poker-near-me/venuePlates.js');
  const Mark = component('src/components/poker-near-me/PokerIdentityMark.jsx', {
    '../../lib/security/imageHosts.js': { safeImageUrl: (url) => url },
    '../../lib/poker-near-me/roomLogo.mjs': { roomLogo: (url) => url },
    './venuePlates': plates,
  }).default;
  const src = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/venue-logos/3096-15bff35e.png';
  let view;
  await act(async () => { view = create(React.createElement(Mark, { src, name: 'Wind Creek', size: 44 })); });
  const image = () => view.root.findByType('img').props;
  assert.match(decodeURIComponent(image().src), /plates\/3096\.webp/);
  assert.deepEqual([image().width, image().height], [70, 44]);
  await act(async () => { image().onError(); });
  assert.equal(image().src, src, 'a plate that will not load falls back to the logo');
  await act(async () => { image().onError(); });
  assert.equal(view.toJSON(), null);
  assert.match(read('src/styles/worlds/poker-near-me-smarterdesign.css'), /\[data-plate\] img \{width:100%;height:100%;object-fit:cover\}/);
});

test('a tournament is called by its name, not by its time and price', () => {
  assert.equal(plainTournamentName("No Limit Hold'em 6:00PM $200 Buy In"), "No Limit Hold'em");
  assert.equal(plainTournamentName("Omaha Hi/Lo 11:15 AM $1,100 Buy-In"), 'Omaha Hi/Lo');
  for (const kept of ['$60 Morning Mayhem $500 GTD', '$10K GTD $160 Nightly', 'NLH w/ $60 Rebuys', '6:00PM $200 Buy In']) assert.equal(plainTournamentName(kept), kept);
  const groups = groupVenueDailyTournamentRows([{ id: 'a', venue_id: 1, tournament_name: "No Limit Hold'em 6:00PM $200 Buy In", start_time: '6:00 PM', buy_in: 200, event_date: '2999-01-01', day_of_week: 'Tuesday', is_active: true }]);
  assert.doesNotMatch(JSON.stringify(groups), /Buy In/);
  assert.match(read('pages/api/poker/daily-tournaments.js'), /tournamentName = plainTournamentName\(/);
});

test('our own tests are not counted as players', async () => {
  // Its own copy: the module remembers that somebody is there, and other tests share this process.
  const { trackPnmAttribution } = await import(new URL('../src/lib/poker-near-me/attribution.js', import.meta.url).href + '?our-own-tests');
  const sent = [];
  const before = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const as = (webdriver) => Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { webdriver, sendBeacon: (url) => { sent.push(url); return true; } } });
  let touch = null;
  globalThis.window = { matchMedia: () => ({ matches: true }), addEventListener: (_name, heard) => { touch = heard; }, removeEventListener() {} };
  try {
    as(true); assert.equal(trackPnmAttribution('page_view', { surface: 'map' }), false);
    as(false); assert.equal(trackPnmAttribution('page_view', { surface: 'map' }), true);
    assert.equal(sent.length, 0, 'an opened page nobody has touched is not a visit yet');
    touch({ isTrusted: false });
    assert.equal(sent.length, 0, 'a program pretending to touch it is not a person');
    touch({ isTrusted: true });
    assert.equal(sent.length, 1);
  } finally { delete globalThis.window; if (before) Object.defineProperty(globalThis, 'navigator', before); }
});

test('a schedule count cut by distance says so, and one is not many', () => {
  assert.equal(scheduleCountLine(1, 1, '50'), '1 Tournament At 1 Venue Within 50 Mi');
  assert.equal(scheduleCountLine(287, 185), '287 Tournaments At 185 Venues');
  assert.equal(scheduleCountLine(undefined, undefined), '0 Tournaments At 0 Venues');
  assert.match(read('pages/hub/daily-tournaments.js'), /scheduleCountLine\(stats\.total, .*distanceFilter !== 'all' \? distanceFilter : null\)/);
});

test('only a link or a button lights up as current, never the last word of a breadcrumb', () => {
  const css = read('src/styles/worlds/poker-near-me-smarterdesign.css');
  assert.match(css, /\.pnm-sd-panel-page\) :is\(a\[aria-current="page"\],button\[aria-pressed="true"\]/);
});
