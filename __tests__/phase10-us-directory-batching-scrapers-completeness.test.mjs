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
  assert.match(src, /series_id:\s*s\._from_tournament_series \? s\.id : toPokerSeriesRouteId\(s\.id\)/);
});

test('scripts/tour_stealth_scraper.py covers all active US tours and repairs expired 2026 single-event URLs', () => {
  const src = read('scripts/tour_stealth_scraper.py');
  for (const code of ['WSOPC', 'WSOP', 'WPT', 'WPTPRIME', 'MSPT', 'RGPS', 'PGT', 'GCPT', 'LIPS', 'PAT', 'SEMINOLE', 'AUPT', 'BPO', 'CPT', 'MONEYMAKER', 'PSOPEN', 'WTP', 'LSPS', 'CCPS', 'PSPS', 'DPT']) {
    assert.ok(src.includes(`("${code}",`), `BUILTIN_TOURS must include ${code}`);
  }
  assert.match(src, /2026-fall-season-golden-expedition/);
  assert.match(src, /2026-rock-n-roll-poker-open-schedule/);
  assert.match(src, /\/open-2026/);
});

test('pages/api/poker/completeness-health.js enforces service-role auth, rate limiting, and edge caching', () => {
  const src = read('pages/api/poker/completeness-health.js');
  assert.match(src, /requireServiceRoleKey\('poker\/completeness-health'\)/);
  assert.match(src, /applyRateLimit\(req,\s*res,\s*LIMITS\.read\)/);
  assert.match(src, /head:\s*true/);
  assert.match(src, /Cache-Control.*public, s-maxage=300, stale-while-revalidate=600/);
});
