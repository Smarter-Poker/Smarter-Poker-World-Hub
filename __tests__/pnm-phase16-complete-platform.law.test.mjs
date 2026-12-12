import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { computeRoomPlaybook, findBustOutBackups } from '../src/lib/poker-near-me/tournamentValue.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 16 Law 1: computeRoomPlaybook computes Weekly Events, Nightly (5 PM+) count, Top Weekly GTD, and Top Value Day accurately and is wired on venues/[id].js', () => {
  const playbook = computeRoomPlaybook([
    { day_of_week: 'Friday', start_time: '7:00 PM', guaranteed: 15000, starting_stack: 25000 },
    { day_of_week: 'Friday', start_time: '11:00 AM', guaranteed: 5000, starting_stack: 15000 },
    { day_of_week: 'Saturday', start_time: '6:30 PM', guaranteed: 10000, starting_stack: 20000 },
  ]);
  assert.equal(playbook.totalEvents, 3);
  assert.equal(playbook.nightlyCount, 2);
  assert.equal(playbook.highestGtd, 15000);
  assert.equal(playbook.deepestStack, 25000);
  assert.equal(playbook.bestValueDay, 'Friday');

  const venuePage = read('pages/hub/venues/[id].js');
  assert.match(venuePage, /data-testid="venue-room-playbook"/, 'venues/[id].js must render venue-room-playbook summary strip');
  assert.match(venuePage, /computeRoomPlaybook/, 'venues/[id].js must invoke computeRoomPlaybook');
});

test('Phase 16 Law 2: findBustOutBackups selects same-state late-reg backup tournaments 60-240m later and is wired in daily-tournaments.js', () => {
  const planned = [{ id: 'ev-1', state: 'NV', start_time: '6:00 PM', venue_name: 'Bellagio', buy_in: 200 }];
  const all = [
    ...planned,
    { id: 'ev-2', state: 'NV', start_time: '7:30 PM', venue_name: 'ARIA', buy_in: 240, guaranteed: 10000 },
    { id: 'ev-3', state: 'NV', start_time: '9:00 PM', venue_name: 'Wynn', buy_in: 300, guaranteed: 20000 },
    { id: 'ev-4', state: 'TX', start_time: '8:00 PM', venue_name: 'Lodge', buy_in: 200, guaranteed: 50000 },
    { id: 'ev-5', state: 'NV', start_time: '6:15 PM', venue_name: 'TooSoon', buy_in: 100 },
  ];
  const backups = findBustOutBackups(planned, all, 3);
  assert.equal(backups.length, 2, 'must return only same-state tournaments 60-240m later');
  assert.equal(backups[0].id, 'ev-3', 'must sort higher GTD backup first');
  assert.equal(backups[1].id, 'ev-2');

  const daily = read('pages/hub/daily-tournaments.js');
  assert.match(daily, /data-testid="daily-bustout-backups"/, 'Session Plan tray must render Plan B Bust-Out Backups');
  assert.match(daily, /data-testid="daily-plan-icm-link"/, 'Session Plan tray must expose ICM / Chop Calc shortcut');
  assert.match(daily, /\/hub\/training\/icm-calculator/, 'ICM shortcut must route to /hub/training/icm-calculator');
});

test('Phase 16 Law 3: daily-tournaments supports shareable ?event=<id> deep-link highlighting and Copy Event Link CTA', () => {
  const daily = read('pages/hub/daily-tournaments.js');
  assert.match(daily, /router\?\.query\?\.event/, 'daily-tournaments must read ?event=<id> deep link');
  assert.match(daily, /daily-highlighted-event/, 'highlighted tournament card must carry data-testid="daily-highlighted-event"');
  assert.match(daily, /data-testid="daily-copy-event-link"/, 'TournamentCard must expose Copy Event Link button');
});

test('Phase 16 Law 4: FestivalBudgetEstimator computes Break-Even & Risk Profile guidance', () => {
  const est = read('src/components/poker-near-me/FestivalBudgetEstimator.jsx');
  assert.match(est, /data-testid="festival-breakeven-guidance"/, 'FestivalBudgetEstimator must render festival-breakeven-guidance');
  assert.match(est, /Cash To Break Even/, 'must display break-even cash target');
});

test('Phase 16 Law 5: pnm_live_canary emits enrichment_telemetry metrics in JSON output', () => {
  const canary = read('scripts/pnm_live_canary.py');
  assert.match(canary, /"enrichment_telemetry":\s*enrichment_telemetry/, 'live canary must include enrichment_telemetry summary');
  assert.match(canary, /"daily_with_stack":/, 'enrichment_telemetry must track daily_with_stack');
});
