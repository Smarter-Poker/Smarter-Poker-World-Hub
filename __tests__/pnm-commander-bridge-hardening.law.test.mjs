import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  SERVABLE_COMMANDER_TOURNAMENT_STATUSES,
  formatCommanderStartInZone,
  mapCommanderTournamentRow,
  fetchCommanderTournamentsForPnm,
} from '../src/lib/poker-near-me/commanderTournamentBridge.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('commanderTournamentBridge: formatCommanderStartInZone converts UTC ISO to venue-local date/day/time', () => {
  // 2026-12-20T01:30:00Z is 2026-12-19 7:30 PM CST (Saturday) in America/Chicago
  const res = formatCommanderStartInZone('2026-12-20T01:30:00.000Z', 'America/Chicago');
  assert.equal(res.event_date, '2026-12-19');
  assert.equal(res.day_of_week, 'Saturday');
  assert.equal(res.start_time, '7:30 PM');
  assert.equal(formatCommanderStartInZone(null, 'America/Chicago'), null);
  assert.equal(formatCommanderStartInZone('not-a-date', 'America/Chicago'), null);
});

test('commanderTournamentBridge: mapCommanderTournamentRow enforces broadcast, test_batch, status, and human_verified precedence', () => {
  const venue = {
    id: 1828,
    name: 'Lodge Card Club',
    slug: 'lodge-card-club',
    city: 'Round Rock',
    state: 'TX',
    latitude: 30.51,
    longitude: -97.68,
    venue_type: 'poker_club',
    timezone: 'America/Chicago',
  };
  const validRow = {
    id: 't-101',
    venue_id: 1828,
    name: 'Saturday Night Freezeout',
    tournament_type: 'freezeout',
    variant: 'NLH',
    scheduled_start: '2026-12-20T01:00:00.000Z',
    buyin_amount: 100,
    buyin_fee: 25,
    guaranteed_pool: 5000,
    starting_chips: 20000,
    late_registration_levels: 8,
    status: 'scheduled',
    broadcast_to_smarter: true,
    settings: {},
  };

  const mapped = mapCommanderTournamentRow(validRow, venue);
  assert.ok(mapped);
  assert.equal(mapped.id, 'cmd_t-101');
  assert.equal(mapped.venue_id, 1828);
  assert.equal(mapped.buy_in, 125);
  assert.equal(mapped.guaranteed, 5000);
  assert.equal(mapped.starting_stack, 20000);
  assert.equal(mapped.late_registration, 'Lvl 8');
  assert.equal(mapped.event_date, '2026-12-19');
  assert.equal(mapped.start_time, '7:00 PM');
  assert.equal(mapped.scrape_source, 'club_commander');
  assert.equal(mapped.human_verified, true);
  assert.equal(mapped.is_commander_tournament, true);

  // Excluded cases
  assert.equal(mapCommanderTournamentRow({ ...validRow, broadcast_to_smarter: false }, venue), null);
  assert.equal(mapCommanderTournamentRow({ ...validRow, settings: { test_batch: 'smoke' } }, venue), null);
  assert.equal(mapCommanderTournamentRow({ ...validRow, status: 'cancelled' }, venue), null);
  assert.equal(mapCommanderTournamentRow({ ...validRow, status: 'completed' }, venue), null);
  assert.ok(SERVABLE_COMMANDER_TOURNAMENT_STATUSES.includes('registering'));
});

test('Commander tournaments keep the venue logo and never present a profile photo as a logo', () => {
  const event = { id: 'event-1', venue_id: 2286, scheduled_start: '2026-12-20T01:00:00Z', broadcast_to_smarter: true };
  const venue = { id: 2286, timezone: 'America/Chicago', profile_photo_url: '/images/room-photo.jpg' };
  const logo = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/venue-logos/2286-351d5a96.png';
  assert.equal(mapCommanderTournamentRow(event, { ...venue, logo_url: logo }).logo_url, logo);
  for (const logo_url of [undefined, null, '']) {
    const mapped = mapCommanderTournamentRow(event, { ...venue, logo_url });
    assert.equal(mapped.logo_url, null);
    assert.equal(Object.hasOwn(mapped, 'profile_photo_url'), false);
  }
});

test('commanderTournamentBridge: fetchCommanderTournamentsForPnm filters out unlisted/suppressed venues and propagates errors as degraded', async () => {
  const makeMockSupabase = ({ tData, tErr = null, vData, vErr = null }) => ({
    from(table) {
      const chain = {
        select() { return chain; },
        eq() { return chain; },
        or() { return chain; },
        in() { return chain; },
        not() { return chain; },
        gte() { return chain; },
        lte() { return chain; },
        ilike() { return chain; },
        order() { return chain; },
        limit() { return chain; },
        then(resolve) {
          if (table === 'commander_tournaments') return resolve({ data: tData, error: tErr });
          return resolve({ data: vData, error: vErr });
        },
      };
      return chain;
    },
  });

  const sbOk = makeMockSupabase({
    tData: [
      { id: '1', venue_id: 10, name: 'Listed Open', scheduled_start: '2026-12-20T01:00:00Z', buyin_amount: 100, status: 'scheduled', broadcast_to_smarter: true },
      { id: '2', venue_id: 20, name: 'Suppressed Room Event', scheduled_start: '2026-12-20T01:00:00Z', buyin_amount: 100, status: 'scheduled', broadcast_to_smarter: true },
    ],
    vData: [
      { id: 10, name: 'Valid Club', city: 'Austin', state: 'TX', venue_type: 'poker_club', is_active: true, is_suppressed: false, canonical_venue_id: null, source: 'manual', data_quality: 'manual_research' },
      { id: 20, name: 'Suppressed Club', city: 'Austin', state: 'TX', venue_type: 'poker_club', is_active: true, is_suppressed: true, canonical_venue_id: null, source: 'manual', data_quality: 'manual_research' },
    ],
  });
  const okRes = await fetchCommanderTournamentsForPnm(sbOk, { rangeStartIso: '2026-12-19T00:00:00Z' });
  assert.equal(okRes.degraded, false);
  assert.equal(okRes.rows.length, 1);
  assert.equal(okRes.rows[0].venue_id, 10);

  const sbErr = makeMockSupabase({ tData: null, tErr: { message: 'db timeout' }, vData: [] });
  const errRes = await fetchCommanderTournamentsForPnm(sbErr);
  assert.equal(errRes.degraded, true);
  assert.deepEqual(errRes.rows, []);
});

test('PNM tournament APIs wire fetchCommanderTournamentsForPnm and normalize venue types', () => {
  const daily = read('pages/api/poker/daily-tournaments.js');
  const eventsCal = read('pages/api/poker/events-calendar.js');
  const calFeed = read('pages/api/poker/calendar-feed.js');

  assert.match(daily, /fetchCommanderTournamentsForPnm/);
  assert.match(daily, /commander_tournaments_unavailable/);
  assert.match(daily, /normType === 'card_room' \|\| normType === 'poker_club'/);
  assert.match(daily, /normType === 'home_game' \|\| normType === 'home_games'/);

  assert.match(eventsCal, /fetchCommanderTournamentsForPnm/);
  assert.match(eventsCal, /is_commander_tournament:\s*true/);

  assert.match(calFeed, /fetchCommanderTournamentsForPnm/);
  assert.match(calFeed, /cmdSlotKeys/);
});

test('Venue claim flow & Club Commander onboarding bridge are wired end-to-end', () => {
  const claimCard = read('src/components/poker-near-me/VenueOwnerClaimCard.jsx');
  const claimPage = read('pages/hub/poker-near-me/claim-venue.js');
  const venueDetail = read('pages/hub/venues/[id].js');

  assert.match(claimCard, /\/commander\/register\?venue_id=/);
  assert.match(claimCard, /\/hub\/poker-near-me\/claim-venue\?venue_id=/);

  assert.match(claimPage, /\/api\/poker\/venue-contributions/);
  assert.match(claimPage, /role:\s*'owner'/);
  assert.match(claimPage, /<SkipToMainLink\s*\/>/);
  assert.match(claimPage, /id="main-content"/);
  assert.match(claimPage, /<h1[\s>]/);

  assert.match(venueDetail, /'is_claimed'/);
  assert.match(venueDetail, /venue\.is_claimed === true \|\| venueContributionAccess\?\.is_claimed === true \|\| claimStatus === 'approved'/);
  assert.match(venueDetail, /upcoming_tournaments:\s*d\.upcoming_tournaments \|\| \[\]/);
  assert.match(venueDetail, /d\.promotions/);
  assert.match(venueDetail, /else if \(venue\.commander_enabled === true\)/);
});

test('Public venue privacy, Commander bridge parity, live-tables totals, promotions, and venues type filters are hardened', () => {
  const pubVenue = read('pages/api/public/venue/[id].js');
  const bridge = read('src/lib/poker-near-me/commanderBridge.mjs');
  const liveTables = read('pages/api/poker/live-tables.js');
  const promos = read('pages/api/poker/promotions.js');
  const venues = read('pages/api/poker/venues.js');

  assert.match(pubVenue, /source,\s*\n\s*data_quality/);
  assert.match(pubVenue, /delete safeVenue\.source/);
  assert.match(pubVenue, /delete safeVenue\.data_quality/);

  assert.match(bridge, /isListedRoom\(v\)/);
  assert.match(bridge, /roundApproxCoord\(/);
  assert.match(bridge, /isGroupPubliclyVisible\(g\)/);
  assert.match(bridge, /linked_entity_type', 'home_group'/);

  assert.match(liveTables, /for \(const vd of mergedBaseVenues\)/);
  assert.match(liveTables, /venue_type:\s*v\.venue_type \|\| null/);
  assert.match(liveTables, /is_commander_live:\s*Boolean\(v\.is_commander_live\)/);

  assert.match(promos, /from\('commander_promotions'\)/);
  assert.match(promos, /source:\s*'club_commander'/);

  assert.match(venues, /effectiveType === 'poker_club' \|\| effectiveType === 'card_room'/);
  assert.match(venues, /\['scraped_verified', 'scraped_inferred', 'manual_research'\]/);
  assert.match(venues, /if \(venue\.commander_enabled\)\s*\{\s*res\.setHeader\('Cache-Control', 'private, no-cache, no-store, must-revalidate'\)/);
});
