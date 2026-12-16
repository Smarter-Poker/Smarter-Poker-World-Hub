/**
 * Phase 39: 2-Day Forensic Audit, Bug Fixes & Smarter.Poker UI/A11y Polish Law Tests
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mapCommanderTournamentRow } from '../src/lib/poker-near-me/commanderTournamentBridge.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 39 P0: mapCommanderTournamentRow preserves scheduled_start for midnight-crossing Near-Me-Now queries', () => {
  const row = mapCommanderTournamentRow(
    {
      id: 't-midnight-1',
      venue_id: 1828,
      name: 'Late Night Turbo',
      scheduled_start: '2026-12-17T06:30:00.000Z',
      buyin_amount: 100,
      buyin_fee: 20,
      status: 'scheduled',
    },
    { id: 1828, name: 'Test Club', timezone: 'America/Chicago', is_active: true }
  );
  assert.ok(row, 'mapped row should not be null');
  assert.equal(row.scheduled_start, '2026-12-17T06:30:00.000Z');
});

test('Phase 39 P0: venues/[id] deduplicates Commander promotions across id prefixes and populates content + type badges', () => {
  const src = read('pages/hub/venues/[id].js');
  assert.match(src, /normalizePromoKey = \(rawId\) => String\(rawId \|\| ''\)\.replace\(\/\^\(\?:cmd_promo_\|commander-promo-\)\/, ''\)/);
  assert.match(src, /content: body,/);
  assert.match(src, /promoKind === 'jackpot'/);
  assert.match(src, /Progressive Jackpot/);
});

test('Phase 39 P0: promotions API uses stable jackpot timestamp, avoids duplicate Jackpot title, and counts high hands & jackpots', () => {
  const apiSrc = read('pages/api/poker/promotions.js');
  assert.match(apiSrc, /const jackpotBucketIso = `\$\{new Date\(\)\.toISOString\(\)\.slice\(0, 13\)\}:00:00\.000Z`;/);
  assert.match(apiSrc, /\/\\bjackpot\\b\/i\.test\(rawName\)/);
  assert.match(apiSrc, /highHandRows\.length \+ jackpotRows\.length/);

  const pageSrc = read('pages/hub/promotions.js');
  assert.match(pageSrc, /matchTitle = \(p\.title \|\| ''\)\.toLowerCase\(\)\.includes\(q\)/);
  assert.match(pageSrc, /promo\.promotion_type === 'jackpot' \? 'Progressive Jackpot' : 'High Hand'/);
  assert.match(pageSrc, /\{promo\.title && \(/);
});

test('Phase 39 P0: clubLiveSnapshot returns real updated_at from latest live floor activity', () => {
  const src = read('src/lib/social/clubLiveSnapshot.mjs');
  assert.match(src, /const latestActivityMs = \[/);
  assert.match(src, /updated_at: latestActivityMs > 0 \? new Date\(latestActivityMs\)\.toISOString\(\) : null,/);
});

test('Phase 39 P1/P2: register.js, clock.js, commander/venues/[id], embeds, claim-venue, and LocationPage hardening & UI polish', () => {
  const regSrc = read('pages/hub/commander/tournament/[id]/register.js');
  assert.match(regSrc, /event: '\*', schema: 'public', table: 'commander_tournament_entries'/);
  assert.match(regSrc, /else if \(!tournamentRes \|\| !tournamentRes\.ok\)/);
  assert.match(regSrc, /setMyEntry\(null\);\s*setRegistered\(false\);/);
  assert.match(regSrc, /\? 'Freeroll'/);
  assert.match(regSrc, /level\.is_break \? 'Break'/);

  const clockSrc = read('pages/hub/commander/tournament/[id]/clock.js');
  assert.match(clockSrc, /tabular-nums/);
  assert.match(clockSrc, /role="tablist"/);
  assert.match(clockSrc, /role="tab"/);
  assert.match(clockSrc, /aria-selected=\{activeTab === tab\.id\}/);
  assert.match(clockSrc, /role="tabpanel"/);

  const cmdVenueSrc = read('pages/hub/commander/venues/[id].js');
  assert.match(cmdVenueSrc, /const \[viewerUserId, setViewerUserId\] = useState\(null\);/);
  assert.match(cmdVenueSrc, /\[id, seoVenue, router\.isReady\]/);

  const dailyEmbedSrc = read('pages/embed/daily-tournaments.js');
  assert.match(dailyEmbedSrc, /timeZone: 'America\/New_York'/);
  assert.match(dailyEmbedSrc, /r\.buy_in === 0\s*\? 'Freeroll'/);

  const venueEmbedSrc = read('pages/embed/poker-venue/[slug].js');
  assert.match(venueEmbedSrc, /\/clock\$\{embedRefParam\}/);
  assert.match(venueEmbedSrc, /Live Clock/);
  assert.match(venueEmbedSrc, /commanderActiveTournaments\.length === 0/);
  assert.match(venueEmbedSrc, /GTD/);

  const claimSrc = read('pages/hub/poker-near-me/claim-venue.js');
  assert.match(claimSrc, /await getFreshAccessToken\(\)/);
  assert.match(claimSrc, /claim_venue_empty_search/);

  const locSrc = read('src/components/poker-near-me/PokerNearMeLocationPage.jsx');
  assert.match(locSrc, /label: stateCode \? 'Cities Represented' : 'States Represented'/);
  assert.match(locSrc, /label: degraded \? 'Snapshot Date' : 'Directory Check'/);
});
