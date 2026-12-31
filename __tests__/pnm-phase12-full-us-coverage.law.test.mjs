import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function readRepo(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('Phase 12 Law 1: daily-tournaments API sorts day=all by (event_date, start_time) so evening/nightly tournaments are never sliced off, and preserves venue_timezone & home_group slugs in compact mode', () => {
  const api = readRepo('pages/api/poker/daily-tournaments.js');
  assert.match(api, /if \(anchor\.kind === 'all'\) \{[\s\S]*?dateKey\(a\)\.localeCompare\(dateKey\(b\)\)/);
  assert.match(api, /timezone:\s*t\.venue_timezone \?\? t\.timezone \?\? null/);
  assert.match(api, /club_code:\s*t\.home_group_club_code \?\? t\.club_code \?\? null/);
  assert.match(api, /slug:\s*t\.home_group_slug \?\? t\.slug \?\? null/);
});

test('Phase 12 Law 2: tournament-schedule-daemon.py uses real venue columns and retains Bravo URL handling, scans 250KB HTML, and stores late registration only as a clean time or level', () => {
  const daemon = readRepo('scripts/tournament-schedule-daemon.py');
  assert.match(daemon, /TOURN_KW\.search\(html\[:250000\]\)/);
  const fields = daemon.match(/SCHEDULE_VENUE_FIELDS = \(([\s\S]*?)\n\)/)?.[1];
  assert.match(fields, /pokeratlas_url,pokeratlas_slug,/);
  assert.doesNotMatch(fields, /bravo_slug|bravo_url/);
  assert.equal(daemon.match(/select=\{SCHEDULE_VENUE_FIELDS\}/g)?.length, 3);
  assert.match(daemon, /venue\.get\("bravo_slug"\)/);
  assert.match(daemon, /venue\.get\("bravo_url"\)/);
  assert.match(daemon, /def clean_late_registration\(/, 'a late registration value is one clean time or level');
  assert.match(daemon, /"late_registration": clean_late_registration\(late_reg\)/);
});

test('Phase 12 Law 3: scrape-targets-tournaments.json covers AR, DE, ME, and NE flagship rooms with zero duplicate slugs', () => {
  const data = JSON.parse(readRepo('data/scrape-targets-tournaments.json'));
  const targets = data.targets || data.venues || [];
  const slugs = new Set();
  const states = new Set();
  for (const r of targets) {
    assert.ok(!slugs.has(r.pa_slug), `Duplicate pa_slug ${r.pa_slug}`);
    slugs.add(r.pa_slug);
    if (r.state) states.add(r.state);
  }
  for (const st of ['AR', 'DE', 'ME', 'NE']) {
    assert.ok(states.has(st), `Missing state ${st} in scrape-targets-tournaments.json`);
  }
});

test('Phase 12 Law 4: daily-tournaments.js fixes late_reg_open filter bug, wires Nightly (5 PM+) time-slot filter, surfaces rebuy/fee/cover tags, and adds Submit Schedule CTA', () => {
  const dt = readRepo('pages/hub/daily-tournaments.js');
  assert.match(dt, /win\?\.status === 'late_reg_open' \|\| win\?\.status === 'open'/);
  assert.match(dt, /data-testid="daily-time-slot-filter"/);
  assert.match(dt, /timeSlotFilter === 'nightly'/);
  assert.match(dt, /data-testid="daily-rebuy-tag"/);
  assert.match(dt, /data-testid="daily-cover-tag"/);
  assert.match(dt, /data-testid="daily-fee-tag"/);
  assert.match(dt, /data-testid="daily-submit-schedule-cta"/);
});

test('Phase 12 Law 5: poker-tours.js adds State and Guarantee Tier filters', () => {
  const pt = readRepo('pages/hub/poker-tours.js');
  assert.match(pt, /data-testid="tour-state-filter"/);
  assert.match(pt, /data-testid="tour-gtd-filter"/);
  assert.match(pt, /selectedState !== 'all'/);
});

test('Phase 12 Law 6: venues/[id].js adds Nightly (5 PM+) filter pill, rebuy_addon, and gradeTournamentStructure to the Daily Tournament Schedule table', () => {
  const v = readRepo('pages/hub/venues/[id].js');
  assert.match(v, /data-testid="venue-nightly-filter-btn"/);
  assert.match(v, /gradeTournamentStructure\(s\)/);
  assert.match(v, /Rebuy\/Addon:/);
});
