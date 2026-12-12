import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('data/tour-source-registry.json includes all major US poker tours and flagship casino series', () => {
  const reg = JSON.parse(read('data/tour-source-registry.json'));
  const tours = reg.tours || {};
  const requiredUsTours = [
    'WSOP', 'WSOPC', 'WPT', 'WPTPRIME', 'MSPT', 'RGPS', 'PGT', 'NAPT',
    'SPT', 'PAT', 'GCPT', 'LIPS', 'MONEYMAKER', 'ROUGHRIDER', 'EASTERNPT',
    'BPO', 'FPN', 'WTP', 'AUPT', 'CLUBWPTG', 'CPT', 'LSPS', 'DPT',
    'BESTBET', 'COMMERCE', 'BAY_101', 'PARX', 'FOXWOODS', 'BIKE',
    'GARDENS', 'MARYLAND_LIVE', 'BEAU_RIVAGE', 'GOLDEN_NUGGET',
    'ARIA', 'THUNDER_VALLEY', 'ORLEANS', 'SOUTH_POINT',
    'VENETIAN', 'WYNN', 'BORGATA', 'SEMINOLE', 'LODGE', 'TCH',
  ];
  for (const code of requiredUsTours) {
    const entry = tours[code];
    assert.ok(entry, `Missing US tour/series ${code} in tour-source-registry.json`);
    assert.ok(typeof entry.tour_name === 'string' && entry.tour_name.length > 0, `${code} must have tour_name`);
    assert.ok(!entry.tour_name.includes('—'), `${code} tour_name must not contain em dash`);
    assert.ok(typeof entry.official_website === 'string' && /^https?:\/\//.test(entry.official_website), `${code} must have official_website`);
  }
  const activeCount = Object.values(tours).filter((t) => t.is_active !== false).length;
  assert.ok(activeCount >= 40, `Expected at least 40 active US tours/series, got ${activeCount}`);
});

test('pages/api/poker/tours.js classifies stationary casino series accurately while keeping SPT traveling', () => {
  const src = read('pages/api/poker/tours.js');
  for (const code of ['PARX', 'FOXWOODS', 'BIKE', 'GARDENS', 'MARYLAND_LIVE', 'BEAU_RIVAGE', 'GOLDEN_NUGGET', 'ARIA', 'THUNDER_VALLEY', 'ORLEANS', 'SOUTH_POINT']) {
    assert.ok(src.includes(`'${code}'`), `STATIONARY_CODES must include ${code}`);
  }
  assert.doesNotMatch(src, /STATIONARY_CODES = new Set\(\[[\s\S]*?'SPT'[\s\S]*?\]\)/);
});

test('pages/api/poker/coverage-audit.js is read-only, private no-store, and fails closed', () => {
  const src = read('pages/api/poker/coverage-audit.js');
  assert.match(src, /Cache-Control', 'private, no-store'/);
  assert.match(src, /requireServiceRoleKey\('poker\/coverage-audit'\)/);
  assert.match(src, /status\(503\)/);
  assert.match(src, /withStartingStack/);
  assert.match(src, /withBlindLevels/);
  assert.match(src, /activeRegistryTotal/);
});
