import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('scripts/tournament-schedule-daemon.py saves one event page to every date of that event', () => {
  const src = read('scripts/tournament-schedule-daemon.py');
  // One event page answers for every saved date of that event, by event number,
  // and for nothing else (2026-12-30; the name-matched family pass saved 0 rows).
  assert.match(src, /slot = \(\*key, _clock_minutes\(row\.get\("start_time"\)\), row\.get\("buy_in"\)\)/);
  assert.match(src, /for row in group:\s+if row\.get\("late_registration"\) != facts\["late_registration"\]:\s+save\(row\["id"\], facts\["late_registration"\]\)/);
  assert.match(src, /sb_patch_exact_row\("venue_daily_tournaments", row_id, \{"late_registration": value\}\)/);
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
