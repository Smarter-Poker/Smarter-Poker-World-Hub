/**
 * Phase 31 Permanent Ecosystem Completeness Laws — World Hub <-> Club Commander
 *
 * Permanently locks all Phase 31 cross-repo upgrades:
 *   1. Inbound ?ref=embed_<id> & ?ref=qr_<id> attribution helper + telemetry allowlist
 *      wired on venue detail and Commander waitlist landing pages.
 *   2. Admin venue-contributions queue enriches claims with venue metadata & domain_match,
 *      and emits venue_claim_approved / venue_claim_rejected notifications on review.
 *   3. Public venue API includes paused Commander tournaments, live clock fields
 *      (current_level, late_reg_open, average_stack, tables_remaining), and floor_heartbeat_at.
 *   4. PNM Promotions feed merges active commander_high_hands alongside commander_promotions.
 *   5. 1-click Pre-Register, Live Clock, and Join Waitlist conversion loops across
 *      daily-tournaments, events-calendar, venues/[id] (including 0-wait open CTA),
 *      embed/poker-venue/[slug], and embed/club/[slug].
 *   6. Google Event rich-result JSON-LD fields on events-calendar.js and strict
 *      missing-slug / --strict exit-code enforcement in check-commander-pnm-bridge-health.mjs.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { analyzeBridgeHealth } from '../scripts/ci/check-commander-pnm-bridge-health.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 31 Law 1: inbound embed/QR referral attribution is allowlisted and wired on venue detail + waitlist', () => {
  const attrSrc = read('src/lib/poker-near-me/attribution.js');
  const telSrc = read('pages/api/poker/search-telemetry.js');
  const venueSrc = read('pages/hub/venues/[id].js');
  const waitlistSrc = read('pages/hub/commander/waitlist/[venueId].js');

  assert.match(attrSrc, /'embed_referral_visit'/);
  assert.match(attrSrc, /'qr_scan_visit'/);
  assert.match(attrSrc, /export function captureInboundPnmReferral/);
  assert.match(telSrc, /'embed_referral_visit'/);
  assert.match(telSrc, /'qr_scan_visit'/);
  assert.match(venueSrc, /captureInboundPnmReferral/);
  assert.match(waitlistSrc, /captureInboundPnmReferral/);
});

test('Phase 31 Law 2: admin venue-contributions enriches venue metadata + domain_match and emits claim decision notifications', () => {
  const adminApi = read('pages/api/admin/venue-contributions.js');
  assert.match(adminApi, /domain_match:\s*domainMatch/);
  assert.match(adminApi, /venue_claim_approved/);
  assert.match(adminApi, /venue_claim_rejected/);
  assert.match(adminApi, /from\('notifications'\)\.insert/);
});

test('Phase 31 Law 3: public/venue/[id].js includes paused tournaments, live clock columns, and floor_heartbeat_at; promotions.js merges commander_high_hands', () => {
  const pubVenue = read('pages/api/public/venue/[id].js');
  const promos = read('pages/api/poker/promotions.js');

  assert.match(pubVenue, /'running',\s*'paused'/);
  assert.match(pubVenue, /current_level/);
  assert.match(pubVenue, /late_reg_open/);
  assert.match(pubVenue, /floor_heartbeat_at/);
  assert.match(promos, /from\('commander_high_hands'\)/);
});

test('Phase 31 Law 4: 1-click Pre-Register, Live Clock, and Join Waitlist loops are wired across PNM pages and both embeds', () => {
  const daily = read('pages/hub/daily-tournaments.js');
  const cal = read('pages/hub/events-calendar.js');
  const venue = read('pages/hub/venues/[id].js');
  const embedVenue = read('pages/embed/poker-venue/[slug].js');
  const embedClub = read('pages/embed/club/[slug].js');

  assert.match(daily, /daily-commander-prereg-link/);
  assert.match(daily, /daily-commander-clock-link/);
  assert.match(daily, /daily-commander-waitlist-link/);
  assert.match(cal, /ec-commander-prereg-link/);
  assert.match(cal, /ec-commander-waitlist-link/);
  assert.match(venue, /venue-commander-prereg-link/);
  assert.match(venue, /commander-open-waitlist-cta/);
  assert.match(embedVenue, /\/hub\/commander\/tournament\/.*\/register/);
  assert.match(embedClub, /\/hub\/commander\/waitlist\/.*\?ref=/);
  assert.match(embedClub, /\/hub\/commander\/tournament\/.*\/register\?ref=/);
});

test('Phase 31 Law 5: events-calendar JSON-LD includes full SportsEvent rich-result fields and bridge-health flags missing slugs + --strict', () => {
  const cal = read('pages/hub/events-calendar.js');
  assert.match(cal, /OfflineEventAttendanceMode/);
  assert.match(cal, /EventScheduled/);
  assert.match(cal, /https:\/\/schema\.org\/InStock/);

  const healthSrc = read('scripts/ci/check-commander-pnm-bridge-health.mjs');
  assert.match(healthSrc, /--strict/);
  const report = analyzeBridgeHealth({
    venues: [{ id: 101, name: 'No Slug Club', city: 'Austin', state: 'TX', commander_enabled: true, is_active: true, is_suppressed: false, canonical_venue_id: null, slug: '' }],
    homeGroups: [],
    socialPages: [],
  });
  assert.equal(report.ok, false);
  assert.equal(report.missingSlugCommanderVenues.length, 1);
  assert.equal(report.missingSlugCommanderVenues[0].id, 101);
});
