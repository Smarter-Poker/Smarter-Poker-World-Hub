import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  normalizeVenueKey,
  analyzeBridgeHealth,
} from '../scripts/ci/check-commander-pnm-bridge-health.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('check-commander-pnm-bridge-health detects hidden Commander venues, duplicate pairs, and home-group visibility drift', () => {
  assert.equal(normalizeVenueKey('The Lodge Card Club', 'Round Rock', 'tx'), 'TX|round rock|lodge');

  const report = analyzeBridgeHealth({
    venues: [
      { id: 1, name: 'Hidden Room', city: 'Austin', state: 'TX', commander_enabled: true, is_active: true, is_suppressed: true },
      { id: 2, name: 'Lodge Card Club', city: 'Round Rock', state: 'TX', commander_enabled: false, is_active: true, is_suppressed: false, canonical_venue_id: null },
      { id: 3, name: 'The Lodge Poker Room', city: 'Round Rock', state: 'TX', commander_enabled: true, is_claimed: true, is_active: true, is_suppressed: false, canonical_venue_id: null },
    ],
    homeGroups: [
      { id: 'hg-1', name: 'Friday NLH', city: 'Austin', state: 'TX', is_active: true, is_private: false, inactivity_hidden_sent_at: null },
    ],
    socialPages: [
      { linked_entity_type: 'home_group', linked_entity_id: 'hg-1', is_public: false },
    ],
  });

  assert.equal(report.ok, false);
  assert.equal(report.hiddenCommanderVenues.length, 1);
  assert.equal(report.hiddenCommanderVenues[0].id, 1);
  assert.equal(report.duplicateCommanderPairs.length, 1);
  assert.equal(report.visibilityMismatchHomeGroups.length, 1);
  assert.equal(report.visibilityMismatchHomeGroups[0].id, 'hg-1');
});

test('Phase 29: embed widget, venue detail live clock/upcoming merge, tournament badges, and claim-venue smoke are wired', () => {
  const embed = read('pages/embed/poker-venue/[slug].js');
  const venueDetail = read('pages/hub/venues/[id].js');
  const dailyUi = read('pages/hub/daily-tournaments.js');
  const eventsUi = read('pages/hub/events-calendar.js');
  const eventsApi = read('pages/api/poker/events-calendar.js');
  const smoke = read('scripts/pnm_playwright_smoke.mjs');

  assert.match(embed, /\?ref=embed_/);
  assert.match(embed, /\/api\/public\/venue\//);
  assert.match(embed, /Join Live Waitlist/);
  assert.match(embed, /Live Room Promotions/);

  assert.match(venueDetail, /data-testid="commander-active-tournaments"/);
  assert.match(venueDetail, /commanderFloor\?\.upcoming_tournaments/);
  assert.match(venueDetail, /combinedUpcoming\.map/);

  assert.match(dailyUi, /data-testid="daily-commander-verified-badge"/);
  assert.match(eventsUi, /data-testid="ec-commander-verified-badge"/);
  assert.match(eventsApi, /current_entries:\s*ct\.current_entries \|\| null/);

  assert.match(smoke, /\/hub\/poker-near-me\/claim-venue/);
});
