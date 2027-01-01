/**
 * The Map page was 22 phone screens long: every page carried all six sections in full.
 * Each page now shows its own section, and every other one as a row that is always on
 * the page and opens in full with one tap (Dan: everything always displays) (2026-12-31).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { PRIMARY_SECTIONS, sectionId } from '../src/components/poker-near-me/pnmSections.js';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const ts = require('typescript');

function component(file) {
  const code = ts.transpileModule(read(file), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  const mod = { exports: {} };
  vm.runInNewContext(code, { module: mod, exports: mod.exports, require: (name) => (name === 'next/link'
    ? { __esModule: true, default: ({ prefetch, ...props }) => React.createElement('a', props) }
    : name === './pnmSections' ? { sectionId } : require(name)) });
  return mod.exports.default;
}

test('every other section is on the page, named, described and one tap from its own page', () => {
  const Rows = component('src/components/poker-near-me/SectionRows.jsx');
  const html = renderToStaticMarkup(React.createElement(Rows, { sections: PRIMARY_SECTIONS, facts: { venues: '11 Rooms Within 50 Mi' } }));
  for (const { key, heading } of PRIMARY_SECTIONS) {
    assert.ok(html.includes(`id="pnm-section-${key}"`), key);
    assert.ok(html.includes(`>${heading}</h2>`), heading);
  }
  for (const slug of ['venues', 'events', 'live-games', 'map', 'saved', 'more']) assert.ok(html.includes(`href="/hub/poker-near-me/${slug}"`), slug);
  assert.ok(html.includes('11 Rooms Within 50 Mi'));
  assert.equal(renderToStaticMarkup(React.createElement(Rows, { sections: [] })), '');
});

test('a section the player asks for opens on this page', () => {
  const page = read('pages/hub/poker-near-me/[pnmTab].js');
  assert.match(page, /const primary = primarySectionForSlug\(key\);\s*if \(primary\) setOpenedSections/);
  for (const key of PRIMARY_SECTIONS.map((s) => s.key)) assert.match(page, new RegExp(`sectionFacts = \\{[\\s\\S]*?\\b${key}: `), `${key} says what it holds`);
});

test('a room card ends in one slim row, not three stacked ones', () => {
  const css = read('src/styles/worlds/poker-near-me-smarterdesign.css');
  assert.match(css, /\.pnm-console-card--venue :is\(\.vc3-actions,\.vc3-actions-primary\) \{display:contents!important\}/);
  assert.match(css, /grid-column:span 2;grid-row:2;[^}]*min-height:48px!important/);
  const panel = read('src/components/poker-near-me/VenuesTabPanel.jsx');
  assert.match(panel, /const FIRST_ON_A_PHONE = 6;/);
  assert.match(panel, /Show More Results \(\{remaining\} Remaining\)/, 'the rest are counted and one tap away');
});

test('upcoming series come first and finished ones are apart', () => {
  const source = read('pages/hub/poker-series.js');
  const start = source.indexOf('function buildSeriesIndex');
  const build = new Function(`${source.slice(start, source.indexOf('\nexport async function getStaticProps'))}; return buildSeriesIndex;`)();
  const rows = build([{ id: 1, name: 'Over', start_date: '2026-04-01', end_date: '2026-04-09' }, { id: 2, name: 'Running', start_date: '2026-12-20', end_date: '2027-01-04' }, { id: 3, name: 'No Dates' }], '2027-01-01');
  assert.deepEqual(rows.filter((r) => r.ahead).map((r) => r.id), [2]);
  assert.match(source, /\[seriesAhead, seriesFinished\]\.map/);
});

test('a room prints each tournament once, in the order they happen', async () => {
  const { feedOnlyRows, roomScheduleGroups } = await import('../src/lib/poker-near-me/roomSchedule.mjs');
  const feed = [
    { id: 'a', event_date: '2027-01-14', start_time: '6:00PM', buy_in: 200, tournament_name: 'Bounty' },
    { id: 'z', event_date: '2027-01-02', start_time: '7:00 PM', buy_in: 50 },
  ];
  const own = [
    { day_of_week: '2027-01-18', event_date: '2027-01-18', start_time: '10:00 AM', buy_in: 135 },
    { day_of_week: '2027-01-14', event_date: '2027-01-14', start_time: '18:00', buy_in: 200 },
    { day_of_week: '2027-01-14', event_date: '2027-01-14', start_time: '9:00 AM', buy_in: 65 },
    { day_of_week: 'Friday', event_date: null, start_time: '7:00 PM', buy_in: 80 },
  ];
  const groups = roomScheduleGroups(own, feed);
  assert.deepEqual(Object.keys(groups), ['2027-01-14', '2027-01-18', 'Friday']);
  assert.deepEqual(groups['2027-01-14'].map((row) => [row.start_time, row.day_of_week, row.id, row.tournament_name]), [['9:00 AM', 'Thursday', undefined, undefined], ['18:00', 'Thursday', 'a', 'Bounty']]);
  assert.deepEqual(feedOnlyRows(groups, feed).map((row) => row.id), ['z'], 'the other table keeps only what this one lacks');
  const page = read('pages/hub/venues/[id].js');
  assert.match(page, /\.\.\.feedOnlyRows\(groupedSchedules, tournamentSchedule\)/);
  assert.match(page, /Show All \{Object\.values\(groupedSchedules\)\.flat\(\)\.length\} Tournaments/, 'the rest are counted and one tap away');
});

test('a saved room is still there when the signal is weak and the copy is old', async () => {
  const store = new Map([['sp_pnm_offline_v1:favorites_venues', JSON.stringify({ v: 1, data: [{ id: 3 }], cachedAt: '2026-12-01T00:00:00Z', expiresAt: 1 })]]);
  globalThis.window = { localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) } };
  try {
    const { readPnmOfflineCache } = await import('../src/lib/poker-near-me/offlineCache.js');
    assert.equal(readPnmOfflineCache('favorites_venues'), null, 'an old copy is not shown as current');
    const copy = readPnmOfflineCache('favorites_venues', { allowExpired: true });
    assert.deepEqual([copy.data[0].id, copy.expired], [3, true]);
  } finally { delete globalThis.window; }
  for (const file of ['pages/hub/venues/[id].js', 'pages/hub/series/[id].js', 'pages/hub/tours/[code].js']) assert.match(read(file), /allowExpired: Boolean\(error\)/, file);
  const saved = read('src/components/poker-near-me/FavoritesTabPanel.jsx');
  assert.match(saved, /allowExpired: true/);
  assert.match(saved, /if \(!fromCopy\) writePnmOfflineCache/, 'a copy of a copy must not look newly read');
  assert.match(saved, /Saved Copy From/);
});
