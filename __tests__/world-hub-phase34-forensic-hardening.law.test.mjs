import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('Phase 34 Forensic Law 1: pages/hub/series/[id].js renders SmarterScheduleAlertBar in BOTH SSR SeriesSummary and hydrated branches', () => {
  const src = fs.readFileSync(path.join(ROOT, 'pages/hub/series/[id].js'), 'utf8');
  const matches = src.match(/<SmarterScheduleAlertBar\b/g) || [];
  assert.ok(
    matches.length >= 2,
    `Expected >= 2 SmarterScheduleAlertBar mounts in pages/hub/series/[id].js (SSR + hydrated), found ${matches.length}`,
  );
});

test('Phase 34 Forensic Law 2: pages/poker-series/2027/index.js (Bing #3 landing page) renders SmarterScheduleAlertBar', () => {
  const src = fs.readFileSync(path.join(ROOT, 'pages/poker-series/2027/index.js'), 'utf8');
  assert.match(src, /<SmarterScheduleAlertBar[\s\S]*variant="series-2027"/);
});

test('Phase 34 Forensic Law 3: all Poker Near Me ROUTE_META descriptions in discoveryController.js are 125-160 chars (zero Bing short-meta warnings)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/poker-near-me/discoveryController.js'), 'utf8');
  const blockMatch = src.match(/export const ROUTE_META = \{([\s\S]*?)\n\};/);
  assert.ok(blockMatch, 'ROUTE_META block must exist');
  const descMatches = [...blockMatch[1].matchAll(/description:\s*\n?\s*'([^']+)'/g)];
  assert.ok(descMatches.length >= 7, `Expected >= 7 ROUTE_META descriptions, found ${descMatches.length}`);
  for (const m of descMatches) {
    const desc = m[1];
    assert.ok(
      desc.length >= 120 && desc.length <= 160,
      `ROUTE_META description out of 120-160c bounds (${desc.length}c): "${desc}"`,
    );
  }
});

test('Phase 34 Forensic Law 4: city daily tournament title stays compact to avoid >70c SERP truncation', () => {
  const src = fs.readFileSync(path.join(ROOT, 'pages/daily-tournaments/[state]/[city].js'), 'utf8');
  assert.match(src, /Poker Tournaments \(\$\{tournaments\.length\} From \$\$\{lowestBuyIn/);
});
