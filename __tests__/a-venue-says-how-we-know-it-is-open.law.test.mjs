// LAW: a venue page says how we know the room is open, or says that we do not (2026-12-31).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { roomProof } from '../src/lib/poker-near-me/venueScheduleFreshness.mjs';
import { isEligibleScrapedOutreachEmail } from '../src/lib/growth/autonomousLeadScraper.server.mjs';

const NOW = Date.parse('2026-12-31T20:00:00Z');
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('an edit to our own record is never shown as a check', () => {
  assert.deepEqual(roomProof({ updated_at: '2026-12-31T10:00:00Z', last_scraped_at: '2026-12-31T10:00:00Z' }, NOW), { confirmed: false, label: 'Not Confirmed Yet. Call Before You Go.' });
  assert.equal(roomProof({ last_verified_at: '2026-11-02T18:00:00Z' }, NOW).label, 'Checked Nov 2, 2026');
  assert.equal(roomProof({ schedule_freshness: { status: 'current', verified_at: '2026-12-30T18:00:00Z' } }, NOW).label, 'Schedule Read Dec 30, 2026');
  assert.equal(roomProof({ schedule_freshness: { status: 'current', verified_at: '2026-11-30T18:00:00Z' } }, NOW).confirmed, false, 'a month old');
  assert.equal(roomProof({ schedule_freshness: { status: 'stale', verified_at: '2026-12-30T18:00:00Z' } }, NOW).confirmed, false);
  assert.equal(roomProof({ is_claimed: true }, NOW).confirmed, true);
  assert.equal(roomProof({ last_verified_at: '2099-01-01T00:00:00Z' }, NOW).confirmed, false, 'a date that has not happened');
  assert.equal(roomProof(null, NOW).confirmed, false);
});

test('the page and its sources drawer both use that answer', () => {
  assert.match(read('pages/hub/venues/[id].js'), /data-room-proof=\{roomProof\(venue\)/);
  const drawer = read('src/components/poker-near-me/VenueProvenanceDrawer.jsx');
  assert.match(drawer, /updated: roomProof\(venue\)\.label/); assert.doesNotMatch(drawer, /last_verified_at \|\| venue\.updated_at/);
});

test('a mailbox of another department is never collected as the poker room', () => {
  for (const email of ['mobileapp@starcasino.com', 'hotelsup@bearrivercasino.com', 'mythoughts@moheganpa.com', 'guestfeedback@rwnewyork.com', 'guest.services@pearlriverresort.com', 'programs@delawarepark.com'])
    assert.equal(isEligibleScrapedOutreachEmail(email, { sourceMethod: 'mailto' }), false, email);
});
