import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SERIES_2027_SCHEDULES } from '../src/content/guides/series2027Schedules.js';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const NEW_2027_SLUGS = [
  'wynn-millions-2027-schedule',
  'seminole-hard-rock-poker-open-2027-schedule',
  'borgata-poker-open-2027-schedule',
  'lodge-championship-series-2027-schedule',
  'pokergo-tour-2027-schedule',
  'napt-las-vegas-2027-schedule',
];

test('Phase 19: 2027 U.S. major series schedule cluster includes all 12 flagship tours with <= 44 char seoTitles', () => {
  assert.ok(SERIES_2027_SCHEDULES.length >= 12, `Expected >= 12 2027 series schedules, got ${SERIES_2027_SCHEDULES.length}`);
  const slugs = new Set(SERIES_2027_SCHEDULES.map((s) => s.slug));
  for (const slug of NEW_2027_SLUGS) {
    assert.ok(slugs.has(slug), `Missing 2027 series schedule hub: ${slug}`);
  }
  for (const s of SERIES_2027_SCHEDULES) {
    assert.ok(s.seoTitle.length <= 44, `${s.slug} seoTitle exceeds 44 chars (${s.seoTitle.length})`);
    assert.ok(!s.description.includes('—'), `${s.slug} description must not contain em dash`);
  }
});

test('Phase 19: /api/ai/series unifies poker_series + tournament_series + 2027 hubs and /api/ai/tours exposes canonical tours', () => {
  const aiSeries = read('pages/api/ai/series/index.js');
  const aiTours = read('pages/api/ai/tours.js');
  assert.ok(aiSeries.includes(".from('poker_series')"), 'pages/api/ai/series/index.js must query poker_series');
  assert.ok(aiSeries.includes(".from('tournament_series')"), 'pages/api/ai/series/index.js must also query tournament_series');
  assert.ok(aiSeries.includes('planningHubs2027'), 'pages/api/ai/series/index.js must include planningHubs2027');
  assert.ok(aiSeries.includes('applyRateLimit(req, res, LIMITS.read)'), '/api/ai/series must be rate-limited');
  assert.ok(aiTours.includes('getMergedToursData'), 'pages/api/ai/tours.js must use getMergedToursData');
  assert.ok(aiTours.includes('applyRateLimit(req, res, LIMITS.read)'), '/api/ai/tours must be rate-limited');
});

test('Phase 19: State daily tournaments page collapses recurring calendar slots and links official schedules', () => {
  const statePage = read('pages/daily-tournaments/[state].js');
  assert.ok(statePage.includes('slotKey'), 'state daily tournaments page must collapse duplicate recurring calendar slots');
  assert.ok(statePage.includes('ev.sourceUrl'), 'state daily tournaments page must link official schedules when available');
});

test('Phase 19: llms.txt, llms-full.txt, and live canary #64-#65 are wired', () => {
  const llms = read('public/llms.txt');
  const llmsFull = read('public/llms-full.txt');
  const canary = read('scripts/seo/verify-live-seo-surface.mjs');

  for (const slug of NEW_2027_SLUGS) {
    assert.ok(llms.includes(`/poker-series/2027/${slug}`), `llms.txt must list ${slug}`);
    assert.ok(llmsFull.includes(`/poker-series/2027/${slug}`), `llms-full.txt must list ${slug}`);
  }
  assert.ok(llms.includes('https://smarter.poker/api/ai/tours'), 'llms.txt must list /api/ai/tours');
  assert.ok(canary.includes('phase19-2027-expanded-series-hubs'), 'canary must include check #64');
  assert.ok(canary.includes('phase19-ai-series-and-tours-apis'), 'canary must include check #65');
});
