import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  formatTournamentStartTime,
  resolveTournamentTimeZone,
  foldIcsLine,
} from '../src/lib/poker-near-me/commanderTournamentDisplay.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 37 DST & late-night rollover: formatTournamentStartTime stays accurate across spring-forward, fall-back, and post-midnight boundaries', () => {
  const vegas = { poker_venues: { id: 1828, name: 'Bellagio', state: 'NV' } };
  const miami = { poker_venues: { id: 2001, name: 'Hard Rock', state: 'FL' } };
  const phoenix = { poker_venues: { id: 2002, name: 'Talking Stick', state: 'AZ' } };

  assert.equal(resolveTournamentTimeZone(vegas), 'America/Los_Angeles');
  assert.equal(resolveTournamentTimeZone(miami), 'America/New_York');
  assert.equal(resolveTournamentTimeZone(phoenix), 'America/Phoenix');

  // Spring forward: 2026-03-08 18:00 UTC -> 11:00 AM PDT in Vegas, 2:00 PM EDT in Miami, 11:00 AM MST in Phoenix (no DST)
  assert.match(formatTournamentStartTime('2026-03-08T18:00:00Z', vegas), /11:00\s*AM.*PDT/);
  assert.match(formatTournamentStartTime('2026-03-08T18:00:00Z', miami), /2:00\s*PM.*EDT/);
  assert.match(formatTournamentStartTime('2026-03-08T18:00:00Z', phoenix), /11:00\s*AM.*MST/);

  // Fall back: 2026-11-01 18:00 UTC -> 10:00 AM PST in Vegas, 1:00 PM EST in Miami
  assert.match(formatTournamentStartTime('2026-11-01T18:00:00Z', vegas), /10:00\s*AM.*PST/);
  assert.match(formatTournamentStartTime('2026-11-01T18:00:00Z', miami), /1:00\s*PM.*EST/);

  // Late-night post-midnight: 2026-12-16T08:30:00Z -> 12:30 AM PST in Vegas (Dec 16)
  assert.match(formatTournamentStartTime('2026-12-16T08:30:00Z', vegas), /December 16.*12:30\s*AM.*PST/);
});

test('Phase 37 RFC 5545: foldIcsLine folds long DESCRIPTION lines to <= 75 UTF-8 octets per line', () => {
  const longDesc = 'DESCRIPTION:Daily Deepstack\\nRegister: https://smarter.poker/hub/commander/tournament/abc-123-def-456/register\\nLive Clock: https://smarter.poker/hub/commander/tournament/abc-123-def-456/clock';
  const folded = foldIcsLine(longDesc);
  const parts = folded.split('\r\n');
  assert.ok(parts.length >= 3, 'long DESCRIPTION must fold across multiple lines');
  for (let i = 0; i < parts.length; i += 1) {
    assert.ok(Buffer.byteLength(parts[i], 'utf8') <= 75, `line ${i} exceeds 75 octets: ${Buffer.byteLength(parts[i], 'utf8')}`);
    if (i > 0) assert.ok(parts[i].startsWith(' '), `continuation line ${i} must start with single space`);
  }
});

test('Phase 37: progressive jackpots in promotions.js, canonical 301 redirect + owner-only manage in commander/venues/[id], offline clock cache, and Add To Calendar in register.js', () => {
  const promos = read('pages/api/poker/promotions.js');
  assert.match(promos, /\.from\('commander_progressive_jackpots'\)/);
  assert.match(promos, /promotion_type:\s*'jackpot'/);

  const cmdVenue = read('pages/hub/commander/venues/[id].js');
  assert.match(cmdVenue, /seoVenue\?\.canonical_venue_id != null/);
  assert.match(cmdVenue, /permanent:\s*true/);
  assert.match(cmdVenue, /isVerifiedOwner/);
  assert.match(cmdVenue, /Manage Club Social Page/);

  const clock = read('pages/hub/commander/tournament/[id]/clock.js');
  assert.match(clock, /cmd_clock_cache_/);
  assert.match(clock, /Offline: Showing Last Synced Level/);

  const reg = read('pages/hub/commander/tournament/[id]/register.js');
  assert.match(reg, /\/api\/poker\/calendar-feed\?venue_id=/);
  assert.match(reg, /Add To Calendar/);
});
