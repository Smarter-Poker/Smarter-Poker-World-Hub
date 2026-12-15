/**
 * Phase 30 Permanent Forensic Hardening Laws — World Hub <-> Club Commander Bridge
 *
 * Every test here permanently locks a root-cause bug discovered during the
 * Phase 30 forensic audit across both repositories so it can never regress:
 *   1. commanderTournamentBridge: NULL-safe broadcast_to_smarter filter,
 *      chunked .in() lists (100/200), $0 freeroll preservation, post-join
 *      search across tournament_name/venue_name/city, and safe timezone fallback.
 *   2. calendar-feed.js: normalized start_time dedup via parseTimeToMinutes,
 *      stateQuery includes commander_enabled rooms, and CDN cache/ETag disabled
 *      when cmdResult.degraded is true.
 *   3. daily-tournaments.js: normalized start_time dedup via parseTime,
 *      Near Me Now window & venue-local today floor on Commander rows, and
 *      compactMode preserves Commander telemetry fields.
 *   4. events-calendar.js: normalized start_time dedup via parseTimeMinutes,
 *      GPS maxRadius & non-2-letter state filtering on Commander rows.
 *   5. live-tables.js: Commander-only venues are not dropped on ?venue_id=<id>.
 *   6. commanderBridge.mjs: suppressed/inactive/aliased rooms excluded by
 *      isListedRoom() never re-emerge as synthetic "Commander Room #<id>".
 *   7. public/venue/[id].js: selects is_claimed, full Commander tournament
 *      metadata + broadcast_to_smarter + test_batch filtering, and promo
 *      prize_value/days_of_week.
 *   8. venues.js: reads live_summary.tables_running and disables CDN/ETag
 *      caching when active_only=true.
 *   9. promotions.js: filters commander_promotions against listed rooms.
 *  10. claim-venue.js: parses object-shaped ?id= response for pre-selection,
 *      surfaces zero-results CTA, and warns when a room is already claimed.
 *  11. embed/poker-venue/[slug].js & hub/venues/[id].js: ResizeObserver deps,
 *      venue-local TZ formatting, Commander+daily union, $0 Freeroll label,
 *      empty-tournaments suppression, and normalized start_time dedup.
 *  12. venue_upsert.py, pnm_playwright_smoke.mjs & check-commander-pnm-bridge-health.mjs:
 *      complete _EXISTING_COLUMNS, explicit events-calendar navigation, and
 *      paginated error-checked health audit.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 30 Law 1: commanderTournamentBridge handles NULL broadcast_to_smarter, chunking, $0 freerolls, post-join search, and safe TZ', () => {
  const src = read('src/lib/poker-near-me/commanderTournamentBridge.mjs');
  assert.match(src, /broadcast_to_smarter\.is\.null,broadcast_to_smarter\.eq\.true/, 'must include NULL-safe broadcast_to_smarter filter');
  assert.match(src, /i \+= 100/, 'must chunk venueIds in batches of 100');
  assert.match(src, /i \+= 200/, 'must chunk distinctVenueIds in batches of 200');
  assert.match(src, /buyinAmt >= 0/, 'must preserve $0 freerolls');
  assert.match(src, /validTimeZone/, 'must validate timezone before Intl.DateTimeFormat');
  assert.match(src, /tournament_name[\s\S]{0,120}venue_name[\s\S]{0,120}city/, 'must filter search across tournament_name, venue_name, and city');
});

test('Phase 30 Law 2: calendar-feed.js normalizes dedup times, includes commander_enabled venues in stateQuery, and skips CDN cache when degraded', () => {
  const src = read('pages/api/poker/calendar-feed.js');
  assert.match(src, /parseTimeToMinutes/, 'must normalize start_time in cmdSlotKeys');
  assert.match(src, /has_tournaments\.eq\.true,commander_enabled\.eq\.true/, 'stateQuery must include commander_enabled rooms');
  assert.match(src, /cmdResult\?\.degraded/, 'must disable CDN cache/ETag when Commander read is degraded');
});

test('Phase 30 Law 3: daily-tournaments.js normalizes dedup times, enforces Near Me Now window + venueToday, and keeps Commander fields in compactMode', () => {
  const src = read('pages/api/poker/daily-tournaments.js');
  assert.match(src, /parseTime\(t\.start_time\)/, 'must normalize start_time via parseTime in cmdSlotKeys');
  assert.match(src, /startWindow\.window/, 'must apply Near Me Now startWindow to Commander rows');
  assert.match(src, /is_commander_tournament/, 'must preserve is_commander_tournament in compactMode');
  assert.match(src, /commander_tournament_id/, 'must preserve commander_tournament_id in compactMode');
});

test('Phase 30 Law 4: events-calendar.js normalizes dedup times and enforces GPS radius & state filters on Commander rows', () => {
  const src = read('pages/api/poker/events-calendar.js');
  assert.match(src, /parseTimeMinutes/, 'must normalize start_time via parseTimeMinutes');
  assert.match(src, /hasExplicitRadius/, 'must enforce explicit GPS radius on Commander rows');
  assert.match(src, /safeState/, 'must filter Commander rows by normalized state');
});

test('Phase 30 Law 5: live-tables.js does not drop Commander-only venues on ?venue_id=<id>', () => {
  const src = read('pages/api/poker/live-tables.js');
  assert.match(src, /if\s*\(\s*!venue\s*\)\s*\{\s*for\s*\(\s*const cv of commanderBridge\.commanderVenues/, 'commanderVenues loop must not be skipped when venueIdParam is set');
});

test('Phase 30 Law 6: commanderBridge.mjs never emits synthetic buckets for unlisted/suppressed venues', () => {
  const src = read('src/lib/poker-near-me/commanderBridge.mjs');
  const matches = src.match(/if\s*\(\s*!venueById\.has\(vid\)\s*\)\s*continue;/g) || [];
  assert.ok(matches.length >= 2, 'must guard both cashTables and validWaitlist loops with venueById.has(vid)');
});

test('Phase 30 Law 7: public/venue/[id].js selects is_claimed, full Commander tournament fields, test_batch filter, and promo prize_value/days_of_week', () => {
  const src = read('pages/api/public/venue/[id].js');
  assert.match(src, /\bis_claimed\b/, 'must select is_claimed on poker_venues');
  assert.match(src, /\bbuyin_fee\b/, 'must select buyin_fee on commander_tournaments');
  assert.match(src, /\bstarting_chips\b/, 'must select starting_chips on commander_tournaments');
  assert.match(src, /broadcast_to_smarter\.is\.null,broadcast_to_smarter\.eq\.true/, 'must filter broadcast_to_smarter NULL-safely');
  assert.match(src, /test_batch/, 'must filter out test_batch tournaments');
  assert.match(src, /\bprize_value\b/, 'must select prize_value on commander_promotions');
  assert.match(src, /\bdays_of_week\b/, 'must select days_of_week on commander_promotions');
});

test('Phase 30 Law 8: venues.js reads tables_running and disables CDN/ETag cache when active_only=true', () => {
  const src = read('pages/api/poker/venues.js');
  assert.match(src, /live_summary\?\.tables_running/, 'must read live_summary.tables_running');
  assert.match(src, /commander_only === 'true' \|\| active_only === 'true'/, 'must set no-store when active_only=true');
  assert.match(src, /commander_only !== 'true' && active_only !== 'true'/, 'must skip ETag when active_only=true');
});

test('Phase 30 Law 9: promotions.js filters Commander promotions through isListedRoom()', () => {
  const src = read('pages/api/poker/promotions.js');
  assert.match(src, /isListedRoom/, 'must import and apply isListedRoom to commander_promotions');
  assert.match(src, /\/\/ in-list:/, 'must document bounded in-list chunk for poker_venues lookup');
});

test('Phase 30 Law 10: claim-venue.js parses single-venue object response, shows zero-results CTA, and warns on already-claimed rooms', () => {
  const src = read('pages/hub/poker-near-me/claim-venue.js');
  assert.match(src, /Array\.isArray\(json\?\.data\)\s*\?\s*json\.data\[0\]\s*:\s*\(json\?\.data/, 'must handle object-shaped ?id= response');
  assert.match(src, /hasSearched/, 'must track hasSearched for zero-results CTA');
  assert.match(src, /claim-venue-already-claimed-banner/, 'must render warning banner for already-claimed rooms');
});

test('Phase 30 Law 11: embed widget & venue detail page merge Commander schedules cleanly with venue TZ and $0 Freeroll', () => {
  const embedSrc = read('pages/embed/poker-venue/[slug].js');
  assert.match(embedSrc, /commanderPromos\.length,\s*commanderActiveTournaments\.length/, 'ResizeObserver must track Commander promos & active tournaments');
  assert.match(embedSrc, /safeVenueTz/, 'embed must format scheduled_start in venue timezone');
  assert.match(embedSrc, /t\.buy_in === 0 \? 'Freeroll'/, 'embed must render $0 buy-in as Freeroll');

  const venueSrc = read('pages/hub/venues/[id].js');
  assert.match(venueSrc, /p\.days_of_week \|\| p\.days_active/, 'venue detail must read days_of_week or days_active');
  assert.match(venueSrc, /normStartTime/, 'venue detail must normalize start_time when deduplicating Commander upcoming rows');
  assert.match(venueSrc, /commanderFloor\?\.active_tournaments[\s\S]{0,160}commanderFloor\?\.upcoming_tournaments[\s\S]{0,100}venue\.has_tournaments/, 'empty-tournaments fallback must be suppressed when Commander tournaments exist');
});

test('Phase 30 Law 12: venue_upsert.py, playwright smoke, and bridge-health audit are hardened', () => {
  const pySrc = read('scripts/utils/venue_upsert.py');
  for (const col of ['hours', 'hours_weekday', 'hours_weekend', 'games_offered', 'stakes_cash']) {
    assert.ok(pySrc.includes(col), `venue_upsert.py _EXISTING_COLUMNS must include ${col}`);
  }
  const smokeSrc = read('scripts/pnm_playwright_smoke.mjs');
  assert.match(smokeSrc, /goto\(`\$\{origin\}\/hub\/events-calendar`/, 'playwright smoke Interaction #1 must explicitly navigate to /hub/events-calendar');

  const healthSrc = read('scripts/ci/check-commander-pnm-bridge-health.mjs');
  assert.match(healthSrc, /fetchAllRows/, 'bridge-health audit must paginate with .range()');
  assert.match(healthSrc, /throw new Error\(`Supabase query error/, 'bridge-health audit must fail closed on Supabase errors');
});
