/**
 * Phase 64 Hardening Law Test:
 * 1. Live Supabase Geo Venues on Club Commander State & City B2B Pages:
 *    - getCityRooms exported from src/lib/server/venueStats.mjs with exact city match + state fallback.
 *    - pages/club-commander/states/[state].js wires getStateRooms, renders Claim Room Free (?venueId=), and emits markdownUrl.
 *    - pages/club-commander/cities/[city].js wires getCityRooms, renders Claim Room Free (?venueId=), and emits markdownUrl.
 * 2. QDF Daily Freshness on Daily Tournament Filter Hubs:
 *    - src/components/seo/DailyTournamentFilterHubPage.jsx emits CollectionPage JSON-LD with dateModified
 *      and renders the live "Updated Today" top-event freshness strip.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getCityRooms } from '../src/lib/server/venueStats.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 64: getCityRooms filters exact city matches and falls back cleanly to state rooms for multi-city metros', async () => {
  const sampleVenues = [
    { id: 101, name: 'The Lodge Card Club', city: 'Round Rock', state: 'TX', is_active: true, venue_type: 'cardroom', poker_tables: 60 },
    { id: 102, name: 'Texas Card House Austin', city: 'Austin', state: 'TX', is_active: true, venue_type: 'cardroom', poker_tables: 30 },
    { id: 103, name: 'Bay 101 Casino', city: 'San Jose', state: 'CA', is_active: true, venue_type: 'cardroom', poker_tables: 40 },
  ];

  // Offline fallback test using fallbackVenues with throwing mock client
  const brokenClient = { from: () => { throw new Error('offline'); } };

  const austin = await getCityRooms('TX', 'Austin', { client: brokenClient, fallbackVenues: sampleVenues, limit: 6 });
  assert.equal(austin.isCityExact, true);
  assert.equal(austin.topRooms.length, 1);
  assert.equal(austin.topRooms[0].id, 102);

  const bayArea = await getCityRooms('CA', 'Bay Area', { client: brokenClient, fallbackVenues: sampleVenues, limit: 6 });
  assert.equal(bayArea.isCityExact, false);
  assert.equal(bayArea.topRooms.length, 1);
  assert.equal(bayArea.topRooms[0].id, 103);
});

test('Phase 64: Club Commander state and city pages wire live Supabase rooms, ?venueId claim links, and markdownUrl', () => {
  const stateSrc = read('pages/club-commander/states/[state].js');
  assert.ok(stateSrc.includes('getStateRooms'), '[state].js must import and call getStateRooms');
  assert.ok(stateSrc.includes('/hub/poker-near-me/claim-venue?venueId='), '[state].js must link Claim Room Free with ?venueId=');
  assert.ok(stateSrc.includes('markdownUrl='), '[state].js must emit markdownUrl in SEOHead');

  const citySrc = read('pages/club-commander/cities/[city].js');
  assert.ok(citySrc.includes('getCityRooms'), '[city].js must import and call getCityRooms');
  assert.ok(citySrc.includes('/hub/poker-near-me/claim-venue?venueId='), '[city].js must link Claim Room Free with ?venueId=');
  assert.ok(citySrc.includes('markdownUrl='), '[city].js must emit markdownUrl in SEOHead');
});

test('Phase 64: DailyTournamentFilterHubPage emits CollectionPage dateModified JSON-LD and Updated Today strip', () => {
  const src = read('src/components/seo/DailyTournamentFilterHubPage.jsx');
  assert.ok(src.includes("'@type': 'CollectionPage'"), 'Missing CollectionPage JSON-LD');
  assert.ok(src.includes('dateModified:'), 'Missing dateModified freshness signal in JSON-LD');
  assert.ok(src.includes('Updated Today'), 'Missing Updated Today freshness strip');
});
