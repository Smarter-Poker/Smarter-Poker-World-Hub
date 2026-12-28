/**
 * Phase-5 World Hub Commander Growth & Retention Law Tests (LAW-RC55 through LAW-RC58)
 *
 *   LAW-RC55 (P5-22): Multi-Day Series / Festival Hub, RFC 5545 .ICS feed, public-only POY, Express Cart
 *   LAW-RC56 (P5-23): Geofenced Waitlist Arrival Check-In ("I'm Here"), exact Haversine, anti-spoof accuracy gate
 *   LAW-RC57 (P5-24): Verified Session Auto-Sync to World Hub Bankroll, HMAC verification_seal_v1, idempotency
 *   LAW-RC58 (P5-25): Opt-In Game-Start & Mutual-Friend Seated Alerts, verified friendship, strict RG suppression
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

import {
  buildSeriesCalendarIcs,
  consolidateSeriesPoyStandings,
  escapeIcsText,
  shapePublicSeriesEvent,
} from '../src/lib/commander/seriesHubHelpers.mjs';
import {
  DEFAULT_GEOFENCE_RADIUS_METERS,
  MAX_ALLOWED_GPS_ACCURACY_METERS,
  haversineMeters,
  evaluateGeofenceArrival,
} from '../src/lib/commander/geofenceCheckIn.js';
import {
  VERIFICATION_SEAL_VERSION,
  VERIFIED_COMMANDER_LABEL,
  signCommanderVerificationSeal,
  verifyCommanderVerificationSeal,
  buildVerifiedSessionNotes,
} from '../src/lib/bankroll/commanderAutoSyncSeal.mjs';
import {
  evaluateRgSuppression,
  filterAlertsByRgSuppression,
  sanitizeStakes,
} from '../src/lib/commander/gameAlertsRg.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const readSrc = (rel) => readFileSync(join(ROOT, rel), 'utf8');

// ---------------------------------------------------------------------------
// LAW-RC55 — P5-22: Multi-Day Series / Festival Hub & RFC 5545 .ICS Feed
// ---------------------------------------------------------------------------
test('LAW-RC55: RFC 5545 .ICS feed escapes text, uses CRLF, and includes all series VEVENTs', () => {
  const ics = buildSeriesCalendarIcs({
    series: {
      id: '11111111-2222-4333-8444-555555555555',
      venue_id: 1828,
      name: 'Spring Poker Festival, Austin; 2026',
      start_date: '2026-04-01T16:00:00Z',
    },
    venue: {
      id: 1828,
      name: 'The Lodge Card Club',
      address: '1401 S IH 35',
      city: 'Round Rock',
      state: 'TX',
    },
    events: [
      {
        id: 'evt-2',
        event_number: 2,
        name: 'Main Event Day 1A',
        game_type: 'nlh',
        buyin_amount: 1100,
        buyin_fee: 100,
        guaranteed_pool: 500000,
        starting_chips: 40000,
        scheduled_start: '2026-04-03T17:00:00Z',
      },
      {
        id: 'evt-1',
        event_number: 1,
        name: 'Opener, Bounty; NLH',
        game_type: 'nlh',
        buyin_amount: 300,
        buyin_fee: 40,
        guaranteed_pool: 100000,
        scheduled_start: '2026-04-01T17:00:00Z',
      },
    ],
    nowMs: Date.parse('2026-03-20T12:00:00Z'),
  });

  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /\r\nVERSION:2\.0\r\n/);
  assert.match(ics, /\r\nEND:VCALENDAR\r\n$/);
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 2);
  assert.equal((ics.match(/END:VEVENT/g) || []).length, 2);
  assert.ok(ics.includes('UID:commander-event-evt-1@smarter.poker'));
  assert.ok(ics.includes('UID:commander-event-evt-2@smarter.poker'));
  // Events sorted chronologically: evt-1 precedes evt-2
  assert.ok(ics.indexOf('commander-event-evt-1') < ics.indexOf('commander-event-evt-2'));
  // Escaped RFC 5545 punctuation
  assert.equal(escapeIcsText('A, B; C\\D\nE'), 'A\\, B\\; C\\\\D\\nE');
});

test('LAW-RC55: POY standings consolidation exposes ONLY public display fields (zero private PII)', () => {
  const standings = consolidateSeriesPoyStandings({
    entryRows: [
      { player_id: 'u-1', finish_position: 1, payout_amount: 25000 },
      { player_id: 'u-1', finish_position: 3, payout_amount: 8000 },
      { player_id: 'u-2', finish_position: 2, payout_amount: 15000 },
    ],
    profilesById: {
      'u-1': {
        id: 'u-1',
        display_name: 'AceGrinder',
        username: 'acegrinder',
        avatar_url: 'https://cdn.smarter.poker/a.png',
        full_name: 'DO NOT LEAK',
        email: 'secret@example.com',
        phone: '555-0100',
      },
      'u-2': {
        id: 'u-2',
        display_name: null,
        username: 'river_shark',
        avatar_url: null,
      },
    },
  });

  assert.equal(standings.length, 2);
  assert.equal(standings[0].rank, 1);
  assert.equal(standings[0].display_name, 'AceGrinder');
  assert.equal(standings[0].points, 160);
  assert.equal(standings[0].wins, 1);
  assert.equal(standings[0].cashes, 2);
  assert.equal(standings[1].display_name, 'river_shark');
  assert.equal(standings[1].points, 75);

  for (const row of standings) {
    assert.equal('full_name' in row, false);
    assert.equal('email' in row, false);
    assert.equal('phone' in row, false);
  }

  const shaped = shapePublicSeriesEvent({ id: 't1', venue_id: 1, name: 'Event 1', status: 'registering' }, 's1');
  assert.equal(shaped.express_eligible, true);
  assert.equal(shaped.express_register_url, '/api/commander-express-register');
});

test('LAW-RC55: Series API, .ICS route, and Festival Hub page obey privacy, headers, and wiring laws', () => {
  const apiSrc = readSrc('pages/api/public/commander-series/[seriesId].js');
  const icsSrc = readSrc('pages/api/public/commander-series/[seriesId]/calendar.ics.js');
  const pageSrc = readSrc('pages/clubs/[slug]/series/[seriesId].js');

  assert.ok(apiSrc.includes("X-Content-Type-Options', 'nosniff'"));
  assert.ok(apiSrc.includes("select('id, display_name, username, avatar_url')"));
  assert.doesNotMatch(apiSrc, /\bfull_name\b|\bemail\b|\bphone\b/);
  assert.ok(apiSrc.includes('.slice(0, 50)'));
  assert.ok(apiSrc.includes('.slice(0, 100)'));

  assert.ok(icsSrc.includes("Content-Type', 'text/calendar; charset=utf-8'"));
  assert.ok(icsSrc.includes("X-Content-Type-Options', 'nosniff'"));

  assert.ok(pageSrc.includes('/api/public/commander-series/'));
  assert.ok(pageSrc.includes('/calendar.ics'));
  assert.ok(pageSrc.includes('/api/commander-express-register'));
  assert.ok(pageSrc.includes('Subscribe To Series Calendar (.ICS)'));
  assert.ok(pageSrc.includes('Multi-Event Express Registration Cart'));
});

// ---------------------------------------------------------------------------
// LAW-RC56 — P5-23: Geofenced Waitlist Arrival Check-In ("I'm Here")
// ---------------------------------------------------------------------------
test('LAW-RC56: Haversine distance and geofence arrival evaluation reject spoofed, low-accuracy, and out-of-range GPS', () => {
  const venueLat = 30.508255;
  const venueLng = -97.678896;

  // Identical coordinates = 0m
  assert.equal(haversineMeters(venueLat, venueLng, venueLat, venueLng), 0);

  // 1 degree of latitude is ~111,195m
  const oneDegLat = haversineMeters(0, 0, 1, 0);
  assert.ok(oneDegLat > 111000 && oneDegLat < 111400);

  // Inside 300m geofence (~111m north) with good accuracy (20m)
  const inside = evaluateGeofenceArrival({
    userLat: venueLat + 0.001,
    userLng: venueLng,
    venueLat,
    venueLng,
    radiusMeters: DEFAULT_GEOFENCE_RADIUS_METERS,
    accuracyMeters: 20,
  });
  assert.equal(inside.allowed, true);
  assert.equal(inside.code, 'VERIFIED');
  assert.ok(inside.distanceMeters > 100 && inside.distanceMeters < 125);

  // Outside 300m geofence (~556m north)
  const outside = evaluateGeofenceArrival({
    userLat: venueLat + 0.005,
    userLng: venueLng,
    venueLat,
    venueLng,
    radiusMeters: 300,
    accuracyMeters: 15,
  });
  assert.equal(outside.allowed, false);
  assert.equal(outside.code, 'OUT_OF_GEOFENCE');
  assert.ok(outside.distanceMeters > 500);

  // Low accuracy (> 250m) rejected even if coordinate is right on top of venue
  const lowAcc = evaluateGeofenceArrival({
    userLat: venueLat,
    userLng: venueLng,
    venueLat,
    venueLng,
    accuracyMeters: MAX_ALLOWED_GPS_ACCURACY_METERS + 1,
  });
  assert.equal(lowAcc.allowed, false);
  assert.equal(lowAcc.code, 'LOW_GPS_ACCURACY');

  // Null Island (0, 0) spoof rejected
  const nullIsland = evaluateGeofenceArrival({
    userLat: 0,
    userLng: 0,
    venueLat,
    venueLng,
    accuracyMeters: 10,
  });
  assert.equal(nullIsland.allowed, false);
  assert.equal(nullIsland.code, 'SPOOFED_COORDINATES');
});

test('LAW-RC56: Waitlist arrival API & waitlist page enforce auth, ownership, no-store, and accuracy reporting', () => {
  const apiSrc = readSrc('pages/api/commander-waitlist-arrive.js');
  const pageSrc = readSrc('pages/hub/commander/waitlist/[venueId].js');

  assert.ok(apiSrc.includes("Cache-Control', 'private, no-store'"));
  assert.ok(apiSrc.includes('supabase.auth.getUser(token)'));
  assert.ok(apiSrc.includes('evaluateGeofenceArrival'));
  assert.ok(apiSrc.includes('arrival_verified_at'));
  assert.ok(apiSrc.includes("arrival_method: 'geofence'"));
  assert.ok(apiSrc.includes('geofence_verified: true'));
  assert.ok(apiSrc.includes('String(entry.player_id || \'\') !== String(user.id)'));

  assert.ok(pageSrc.includes("'/api/commander-waitlist-arrive'"));
  assert.ok(pageSrc.includes("'/api/commander/waitlist/arrive'"));
  assert.ok(pageSrc.includes('accuracy_meters'));
  assert.ok(pageSrc.includes("I&apos;m Here - Verify Arrival"));
});

// ---------------------------------------------------------------------------
// LAW-RC57 — P5-24: Verified Session Auto-Sync to World Hub Bankroll
// ---------------------------------------------------------------------------
test('LAW-RC57: HMAC verification_seal_v1 signs deterministically and rejects tampered payloads', () => {
  const secret = 'test-commander-seal-secret-2026';
  const payload = {
    userId: 'user-abc',
    sessionId: 'sess-123',
    venueId: 1828,
    grossIn: 500,
    grossOut: 1240.5,
    entryDate: '2026-12-28',
  };

  const seal = signCommanderVerificationSeal(payload, secret);
  assert.ok(seal.startsWith(`${VERIFICATION_SEAL_VERSION}:`));
  assert.equal(verifyCommanderVerificationSeal(seal, payload, secret), true);

  // Tampered cash-out fails verification
  assert.equal(
    verifyCommanderVerificationSeal(seal, { ...payload, grossOut: 9999 }, secret),
    false
  );
  // Wrong secret fails verification
  assert.equal(verifyCommanderVerificationSeal(seal, payload, 'wrong-secret'), false);

  const notes = buildVerifiedSessionNotes(seal, '2/5 NLH');
  assert.ok(notes.includes(VERIFIED_COMMANDER_LABEL));
  assert.ok(notes.includes(seal));
});

test('LAW-RC57: Bankroll auto-sync API, VerifiedCommanderSeal badge, and settings page obey security and wiring laws', () => {
  const apiSrc = readSrc('pages/api/bankroll/auto-sync-commander.js');
  const badgeSrc = readSrc('src/components/bankroll/VerifiedCommanderSeal.jsx');
  const settingsSrc = readSrc('pages/hub/commander/profile/settings.js');

  assert.ok(apiSrc.includes("Cache-Control', 'private, no-store"));
  assert.ok(apiSrc.includes('guardBankrollRequest'));
  assert.ok(apiSrc.includes('signCommanderVerificationSeal'));
  assert.ok(apiSrc.includes('isExternalRefConflict'));
  assert.ok(apiSrc.includes('.slice(0, MAX_SYNC_BATCH)'));
  assert.doesNotMatch(apiSrc, /\bfull_name\b|\bemail\b|\bphone\b/);

  assert.ok(badgeSrc.includes('Verified by Club Commander'));
  assert.ok(badgeSrc.includes('verification_seal_v1'));

  assert.ok(settingsSrc.includes('VerifiedCommanderSeal'));
  assert.ok(settingsSrc.includes('/api/bankroll/auto-sync-commander'));
});

// ---------------------------------------------------------------------------
// LAW-RC58 — P5-25: Opt-In Game-Start & Mutual-Friend Seated Alerts + Strict RG Suppression
// ---------------------------------------------------------------------------
test('LAW-RC58: RG suppression blocks globally and venue-excluded users while ignoring expired/lifted exclusions', () => {
  const nowMs = Date.parse('2026-12-28T18:00:00Z');

  // Global self-exclusion suppresses all venues
  const globalRg = evaluateRgSuppression({
    exclusions: [{ scope: 'global', venue_id: null, expires_at: '2027-01-28T18:00:00Z', lifted_at: null }],
    venueId: '1828',
    nowMs,
  });
  assert.equal(globalRg.suppressed, true);
  assert.equal(globalRg.globalExcluded, true);
  assert.equal(globalRg.code, 'RG_SUPPRESSED');

  // Venue-specific self-exclusion suppresses only that venue
  const venueRgBlocked = evaluateRgSuppression({
    exclusions: [{ scope: 'venue', venue_id: '1828', expires_at: null, lifted_at: null }],
    venueId: '1828',
    nowMs,
  });
  assert.equal(venueRgBlocked.suppressed, true);
  assert.equal(venueRgBlocked.venueExcluded, true);
  assert.equal(venueRgBlocked.code, 'RG_SUPPRESSED');

  const venueRgOther = evaluateRgSuppression({
    exclusions: [{ scope: 'venue', venue_id: '1828', expires_at: null, lifted_at: null }],
    venueId: '9999',
    nowMs,
  });
  assert.equal(venueRgOther.suppressed, false);

  // Expired or lifted exclusions do not suppress
  const expiredOrLifted = evaluateRgSuppression({
    exclusions: [
      { scope: 'global', venue_id: null, expires_at: '2026-12-01T00:00:00Z', lifted_at: null },
      { scope: 'global', venue_id: null, expires_at: null, lifted_at: '2026-12-20T00:00:00Z' },
    ],
    venueId: '1828',
    nowMs,
  });
  assert.equal(expiredOrLifted.suppressed, false);

  // filterAlertsByRgSuppression removes excluded-venue alerts and wipes all on global exclusion
  const alerts = [
    { id: 'a1', venue_id: '1828' },
    { id: 'a2', venue_id: '9999' },
  ];
  assert.deepEqual(
    filterAlertsByRgSuppression(alerts, venueRgBlocked).map((a) => a.id),
    ['a2']
  );
  assert.deepEqual(filterAlertsByRgSuppression(alerts, globalRg), []);
  assert.equal(sanitizeStakes('2/5 — NLH!'), '2/5-NLH');
});

test('LAW-RC58: Game alerts API & notifications panel enforce RG_SUPPRESSED, mutual friendship, and public-only profiles', () => {
  const apiSrc = readSrc('pages/api/commander-game-alerts.js');
  const panelSrc = readSrc('src/components/commander/player/GameStartAlertsPanel.jsx');
  const notifSrc = readSrc('pages/hub/commander/notifications/index.js');

  assert.ok(apiSrc.includes("Cache-Control', 'private, no-store'"));
  assert.ok(apiSrc.includes("code: 'RG_SUPPRESSED'"));
  assert.ok(apiSrc.includes("code: 'MUTUAL_FRIENDSHIP_REQUIRED'"));
  assert.ok(apiSrc.includes("from('friendships')"));
  assert.ok(apiSrc.includes("from('commander_self_exclusions')"));
  assert.ok(apiSrc.includes("select('id, display_name, username, avatar_url')"));
  assert.doesNotMatch(apiSrc, /\bfull_name\b|\bemail\b|\bphone\b/);
  assert.ok(apiSrc.includes('.slice(0, 50)'));

  assert.ok(panelSrc.includes('/api/commander-game-alerts'));
  assert.ok(panelSrc.includes('RG_SUPPRESSED'));
  assert.ok(notifSrc.includes('GameStartAlertsPanel'));
});
