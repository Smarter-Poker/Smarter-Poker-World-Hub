/**
 * A DATED FIXTURE PINS ITS CLOCK (2026-12-01).
 *
 * On 2026-12-01 every pull request went red on a test nobody had touched.
 * Its fixture stop was dated 2026-12-01 to 2026-12-10 and the code under test
 * sorted stops into "upcoming" and "current" against the real clock, so the
 * day the calendar reached the fixture the verdict flipped (fixed in #3470).
 * The test had been passing on luck: the date it ran on.
 *
 * A probe ran every node suite in __tests__ with the wall clock moved to
 * 2026-12-20, 2027-02-01, 2027-04-15 and 2027-06-01 (vm contexts included).
 * One more suite flipped: the Weekly Wire V3 edition lists only live series
 * that have not ended, its series fixture ends 2026-12-15, and the edition
 * was curated at Date.now(), so its radar would have emptied on 2026-12-16.
 *
 * Each suite below now fixes the instant its dated fixtures are judged at,
 * either by passing the clock the code takes (nowMs) or by mocking Date. This
 * law fails if any of them goes back to reading the wall clock. Add a suite
 * here when you pin one; never remove the pin to make a test pass.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (name) => readFileSync(fileURLToPath(new URL(`./${name}`, import.meta.url)), 'utf8');

// suite -> the pin it must keep, and a dated fixture the pin protects.
const PINNED_SUITES = {
  'poker-near-me-tour-stop-scope.test.mjs': {
    // 2026-12-21: the pin moved from module top level into the suite's own
    // test() wrapper. Switched on at import time it stayed on for every file
    // imported into the same process (tests-do-not-leak-process-state law).
    pins: [
      /^const PINNED_NOW = Date\.parse\('2026-11-15T18:00:00Z'\);$/m,
      /^function test\(name, fn\) \{\n  return nodeTest\(name, async \(t\) => \{\n    mock\.timers\.enable\(\{ apis: \['Date'\], now: PINNED_NOW \}\);$/m,
    ],
    fixture: "stop_start_date: '2026-12-01', stop_end_date: '2026-12-10'",
  },
  'weekly-wire-v3-suite.test.mjs': {
    pins: [
      /const nowMs = Date\.parse\('2026-11-25T16:00:00Z'\);\n\s*const nowIso = new Date\(nowMs\)\.toISOString\(\);/,
      /enrichMetaDescriptions: false,\n\s*nowMs,\n\s*\}\);/,
    ],
    fixture: "end_date: '2026-12-15'",
  },
};

test('the law reads the suites it guards', () => {
  const names = Object.keys(PINNED_SUITES);
  assert.ok(names.length >= 2, `Expected the pinned suites, found ${names.length}`);
  for (const name of names) assert.ok(read(name).length > 1000, `${name} is missing or empty`);
});

test('every suite with a dated fixture still pins the clock it is judged at', () => {
  const unpinned = [];
  for (const [name, { pins, fixture }] of Object.entries(PINNED_SUITES)) {
    const text = read(name);
    assert.ok(text.includes(fixture), `${name} no longer carries the dated fixture this law protects; update the law`);
    for (const pin of pins) if (!pin.test(text)) unpinned.push(`${name} -> ${pin}`);
  }
  assert.deepEqual(unpinned, [],
    'A test whose fixture is dated must not read the wall clock: the day the calendar reaches the fixture, '
    + 'the verdict flips for every pull request. Pin the clock (pass now, or mock Date).');
});

test('the weekly wire edition is curated at the pinned instant, not at Date.now()', () => {
  const text = read('weekly-wire-v3-suite.test.mjs');
  const body = text.slice(text.indexOf("test('Weekly Wire V3 curates Spot Of The Week"));
  const end = body.indexOf('\ntest(', 1);
  const curated = end > 0 ? body.slice(0, end) : body;
  assert.ok(curated.includes('curateWeeklyWireEdition(db'), 'the curated-edition test was not found');
  assert.doesNotMatch(curated, /new Date\(\)|Date\.now\(\)/);
});
