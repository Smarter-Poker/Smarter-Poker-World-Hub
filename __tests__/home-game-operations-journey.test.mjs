// Player Journey, alert delivery figures and support diagnostics on the staff
// Home Game Operations page (2026-12-17).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  incompleteReport, DELIVERY_SECTIONS, JOURNEY_FIGURES, OPERATIONS_SECTIONS, allAttentionCount, attentionCount, diagnosticRows, journeyRate,
} from '../src/lib/home-games/operationsReport.mjs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const migration = read('supabase/migrations/20261217183242_home_game_operations_signals.sql');

test('every new figure is one the database returns, and none repeats an old one', () => {
  const old = new Set(OPERATIONS_SECTIONS.flatMap((s) => s.figures.map(([k]) => k)));
  for (const [key] of DELIVERY_SECTIONS.flatMap((s) => s.figures)) {
    assert.ok(!old.has(key), `${key} is new`);
    assert.match(migration, new RegExp(`'${key}',`), `${key} comes from hg_desk_ops or hg_read_quality`);
  }
  const journey = migration.slice(migration.indexOf('CREATE FUNCTION public.hg_journey_ops'), migration.indexOf('CREATE FUNCTION public.hg_daily_summary'));
  for (const [key] of JOURNEY_FIGURES) assert.match(journey, new RegExp(`'${key}',`), `${key} comes from hg_journey_ops`);
});

test('failed emails and open operational alerts count toward review; volumes do not', () => {
  assert.equal(allAttentionCount({ emailFailed: 2, opsAlerts: 1, emailSent: 40, cappedPush: 9, support: 1 }), 4);
  assert.equal(allAttentionCount({ failedPush: 1 }), attentionCount({ failedPush: 1 }));
  assert.equal(allAttentionCount(null), 0);
});

test('journey rates are shares of the previous step, blank when undefined', () => {
  const j = { listingViews: 200, joinRequests: 20, approvals: 10, firstRsvp: 0, firstSeatLock: 3 };
  assert.equal(journeyRate(j, 0), '');
  assert.equal(journeyRate(j, 1), '10% Of Previous Step');
  assert.equal(journeyRate(j, 2), '50% Of Previous Step');
  assert.equal(journeyRate(j, 4), '', 'no rate after a zero step');
  assert.equal(journeyRate(null, 1), '');
});

test('diagnostic rows show only known fields, as text, at most five errors', () => {
  const rows = diagnosticRows({ pushPermission: 'denied', pushSubscribed: false, online: true, browser: 'Safari', secret: 'x',
    errors: ['a', 'b', 'c', 'd', 'e', 'f'] });
  assert.deepEqual(rows.slice(0, 4), [['Push Permission', 'denied'], ['Push Subscription', 'No'], ['Browser', 'Safari'], ['Online', 'Yes']]);
  assert.equal(rows.filter(([label]) => label.startsWith('Recent Error')).length, 5);
  assert.ok(!rows.some(([, value]) => value === 'x'));
  assert.deepEqual(diagnosticRows(null), []);
  assert.deepEqual(diagnosticRows([1]), []);
});

test('the route adds the journey after admin authorization, and the page shows it with case diagnostics', () => {
  const api = read('pages/api/admin/pnm-search-gaps.js');
  assert.match(api, /await authorize[^]*?return;[^]*?adm\.rpc\('hg_journey_ops',\{p_days:days\}\)/);
  assert.match(api, /journey:journey\.error\?null:journey\.data/);
  const page = read('pages/hub/admin/home-game-operations.js');
  assert.match(page, /aria-label="Player Journey"/);
  assert.match(page, /diagnosticRows\(t\.diagnostics\)/);
  assert.match(page, /DELIVERY_SECTIONS/);
  assert.doesNotMatch(page, /\u2014/);
});

test('the public listing counts a view without anything about the viewer', () => {
  const route = read('pages/api/public/home-games/[slug].js');
  assert.match(route, /rpc\('hg_count_listing_view', \{ p_group: group\.id \}\)/);
  assert.match(route, /if \(req\.query\.preview !== '1' && !LISTING_CRAWLER/);
  const call = route.slice(route.indexOf("rpc('hg_count_listing_view'"), route.indexOf("rpc('hg_count_listing_view'") + 120);
  assert.doesNotMatch(call, /user|ip|forwarded|session/i);
  assert.ok(route.indexOf("hg_count_listing_view") > route.indexOf('!group.is_active'), 'only an active group is counted');
});

test('only complete review queues and counts allow an all clear',()=>{
  const report={review:{safety:[],ageFlags:[]}};
  for(const section of [...OPERATIONS_SECTIONS,...DELIVERY_SECTIONS]) {
    if(section.attention) for(const [key] of section.figures) report[key]=0;
  }
  assert.equal(incompleteReport(report),false);
  for(const patch of [{review:null},{review:{safety:[]}},{opsAlerts:-1},{failedPush:null},{support:'0'}])
    assert.equal(incompleteReport({...report,...patch}),true);
});

test('legacy support messages are rechecked before rendering',()=>{
  assert.deepEqual(diagnosticRows({browser:{id:'private'},errors:['123 Main Street','pass=AB12',{}]}),
    [['Recent Error 1','[private]'],['Recent Error 2','[private]']]);
});
