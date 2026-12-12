import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('scripts/tournament-schedule-daemon.py propagates exact-event detail enrichment across the full parent/child family', () => {
  const src = read('scripts/tournament-schedule-daemon.py');
  assert.match(src, /family_id = matched_rec\.get\("parent_tournament_id"\) or matched_rec\.get\("id"\)/);
  assert.match(src, /sib\.get\("id"\) == family_id/);
  assert.match(src, /sib\.get\("parent_tournament_id"\) == family_id/);
  assert.match(src, /for target_rec in target_recs:/);
  assert.match(src, /sb_patch_exact_row\(\s*"venue_daily_tournaments",\s*target_rec\.get\("id"\),\s*patch,/);
});

test('RichTourCard skips redundant per-card /api/poker/tours fetches when prefetchedTour or batched upcoming_series is provided', () => {
  const src = read('src/components/poker-near-me/RichTourCard.jsx');
  assert.match(src, /function RichTourCard\(\{ venue, prefetchedTour = null,/);
  assert.match(src, /const hasBatchedTour = Boolean\(prefetchedTour \|\| Array\.isArray\(venue\.tour_card_data\?\.upcoming_series\)\)/);
  assert.match(src, /const swrKey = \(tourCode && !hasBatchedTour\)/);
  assert.match(src, /const tour = prefetchedTour \|\| swrData\?\.data\?\.\[0\] \|\| null/);
});

test('pages/hub/events-calendar.js renders structure details and safe Structure/Schedule PDF links', () => {
  const src = read('pages/hub/events-calendar.js');
  assert.match(src, /event\.starting_stack \|\| event\.starting_chips/);
  assert.match(src, /event\.level_duration_minutes \|\| event\.blind_levels/);
  assert.match(src, /Late Reg:\s*\{lateRegDisplay\}/);
  assert.match(src, /Rules:\s*\{event\.rebuy_addon\}/);
  assert.match(src, /Bounty:\s*\{bountyDisplay\}/);
  assert.match(src, /const hasStructurePdf = \/\^https\?:\\\/\\\/\/i\.test\(structurePdfUrl\)/);
  assert.match(src, /const hasSchedulePdf = \/\^https\?:\\\/\\\/\/i\.test\(event\.schedule_pdf_url \|\| ''\)/);
  assert.match(src, /Structure PDF/);
  assert.match(src, /Schedule PDF/);
});
