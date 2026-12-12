import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const REQUIRED_HUBS = [
  '/daily-tournaments',
  '/poker-series/2027',
  '/compare/best-free-poker-courses',
  '/compare/best-free-poker-odds-calculators',
  '/compare/best-free-poker-icm-calculators',
  '/compare/best-live-poker-room-finders',
  '/learn/best-poker-players-of-all-time',
  '/research/2027-us-live-poker-room-and-tournament-index',
  '/es/poker-academy',
  '/pt/poker-academy',
];

test('Phase 20: Homepage LandingProductSummary passes internal link equity to all 10 flagship discovery hubs', () => {
  const src = read('src/components/landing/LandingProductSummary.js');
  for (const hub of REQUIRED_HUBS) {
    assert.ok(src.includes(hub), `LandingProductSummary.js must link directly to ${hub}`);
  }
  assert.ok(!src.includes('—'), 'LandingProductSummary.js must not contain raw em dashes');
});

test('Phase 20: /.well-known/ai-facts.json, /api/ai/facts, and /api/ai/knowledge-graph stay in 100% parity across all 10 hubs', () => {
  const wellKnown = read('public/.well-known/ai-facts.json');
  const factsApi = read('pages/api/ai/facts.js');
  const kg = read('pages/api/ai/knowledge-graph.js');

  for (const hub of REQUIRED_HUBS) {
    assert.ok(wellKnown.includes(hub), `public/.well-known/ai-facts.json must include ${hub}`);
    assert.ok(factsApi.includes(hub), `pages/api/ai/facts.js must include ${hub}`);
    assert.ok(kg.includes(hub), `pages/api/ai/knowledge-graph.js must include ${hub}`);
  }
  assert.ok(wellKnown.includes('/api/ai/daily-tournaments'), 'ai-facts.json must include /api/ai/daily-tournaments');
  assert.ok(wellKnown.includes('/api/ai/tours'), 'ai-facts.json must include /api/ai/tours');
});
