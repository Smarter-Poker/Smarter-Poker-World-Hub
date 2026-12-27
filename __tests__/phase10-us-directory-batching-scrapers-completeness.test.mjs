import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('pages/api/poker/tours.js supports tour_codes batch filtering and non-degraded edge caching', () => {
  const src = read('pages/api/poker/tours.js');
  assert.match(src, /req\.query\.tour_codes/);
  assert.match(src, /codeSet\.has\(String\(t\.tour_code \|\| ''\)\.toUpperCase\(\)\)/);
  assert.match(src, /res\.setHeader\('Cache-Control',\s*'public, s-maxage=300, stale-while-revalidate=600'\)/);
});

test('pages/api/poker/events-calendar.js merges tournament_series with poker_series without duplicates', () => {
  const src = read('pages/api/poker/events-calendar.js');
  assert.match(src, /const buildTournamentSeriesQuery = \(\) =>/);
  assert.match(src, /sb\.from\('tournament_series'\)/);
  assert.match(src, /seenSeriesUids/);
  assert.match(src, /if \(s\._from_tournament_series\) seriesEventObj\.series_id = s\.id;/);
});

test('scripts/tour_stealth_scraper.py covers all active US tours and moves no stored address to a page nobody has read', () => {
  const src = read('scripts/tour_stealth_scraper.py');
  for (const code of ['WSOPC', 'WSOP', 'WPT', 'WPTPRIME', 'MSPT', 'RGPS', 'PGT', 'GCPT', 'LIPS', 'PAT', 'SEMINOLE', 'AUPT', 'BPO', 'CPT', 'MONEYMAKER', 'PSOPEN', 'WTP', 'LSPS', 'CCPS', 'PSPS', 'DPT']) {
    assert.ok(src.includes(`("${code}",`), `BUILTIN_TOURS must include ${code}`);
  }
  // 2026-12-24: the three "evergreen" moves this test used to pin were never read.
  // RunGood's was a 404 and the Seminole and World Tavern home pages carry no
  // schedule rows; the first run of that release turned two "between seasons"
  // sources into errors. Behaviour is proven in scripts/test_tour_stealth_scraper.py.
  const select = src.slice(src.indexOf('def select_schedule_url('), src.indexOf('def load_tours('));
  assert.ok(select.length > 0);
  assert.doesNotMatch(src, /rungood\.com\/pages\/schedule/);
  assert.doesNotMatch(select, /return 'https:\/\/www\.seminolehardrockpokeropen\.com\/'/);
  assert.doesNotMatch(select, /return 'https:\/\/www\.worldtavernpoker\.com\/'/);
  assert.doesNotMatch(select, /2026-fall-season-golden-expedition' in url|2026-rock-n-roll-poker-open-schedule' in url|endswith\('\/open-2026'\)/);
});

test('pages/api/poker/completeness-health.js enforces service-role auth, rate limiting, and edge caching', () => {
  const src = read('pages/api/poker/completeness-health.js');
  assert.match(src, /requireServiceRoleKey\('poker\/completeness-health'\)/);
  assert.match(src, /applyRateLimit\(req,\s*res,\s*LIMITS\.read\)/);
  assert.match(src, /head:\s*true/);
  assert.match(src, /Cache-Control.*public, s-maxage=300, stale-while-revalidate=600/);
});
