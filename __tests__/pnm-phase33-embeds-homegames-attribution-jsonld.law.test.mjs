import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 33: embeds preserve high_hand_ticker/high_hands, live clock badges, and ref=embed_ attribution', () => {
  const clubEmbed = read('pages/embed/club/[slug].js');
  const venueEmbed = read('pages/embed/poker-venue/[slug].js');

  assert.match(clubEmbed, /high_hand_ticker:\s*gJson\.high_hand_ticker \|\| null/);
  assert.match(clubEmbed, /t\.current_level/);
  assert.match(clubEmbed, /t\.late_reg_open/);
  assert.match(clubEmbed, /https:\/\/smarter\.poker\/display\/.*ref=\$\{embedRef\}/);

  assert.match(venueEmbed, /data-testid="embed-commander-high-hands"/);
  assert.match(venueEmbed, /at\.current_level/);
  assert.match(venueEmbed, /at\.late_reg_open/);
  assert.match(venueEmbed, /webcal:\/\/smarter\.poker\/api\/poker\/calendar-feed\?venue_id=.*&ref=/);
});

test('Phase 33: home-games page exposes Cash vs Tournament format filter with URL sync', () => {
  const homeGamesPage = read('pages/hub/home-games.js');
  assert.match(homeGamesPage, /id="home-games-format"/);
  // 2026-12-30: the address is written and read by one codec, so every filter survives a reload and sign-in.
  assert.match(homeGamesPage, /const nextQuery = directoryQuery\(\{ filters, /);
  assert.match(read('src/lib/home-games/searchFilters.mjs'), /put\('format', filters\.format, 'all'\)/);
  // 2026-12-22: the format filter is the shared directory filter, so a saved
  // search alert matches exactly what this list shows.
  assert.match(homeGamesPage, /directoryFilter\(night\.matches\.map\(game => game\.row\),\s*\{ filters, search: searchQuery \}, userLocation\)/);
  assert.match(read('src/lib/home-games/savedSearchMatch.mjs'), /v\.next_game_format/);
});

test('Phase 33: events-calendar and daily-tournaments render structure, pin UTC date, and carry ref attribution on Commander CTAs', () => {
  const eventsPage = read('pages/hub/events-calendar.js');
  const dailyPage = read('pages/hub/daily-tournaments.js');

  assert.match(eventsPage, /Structure:\s*\{event\.structure\}/);
  assert.match(eventsPage, /\/register\?ref=pnm_events_calendar/);
  assert.match(eventsPage, /\/clock\?ref=pnm_events_calendar/);
  assert.match(eventsPage, /\/waitlist\/.*\?ref=pnm_events_calendar/);

  assert.match(dailyPage, /new Date\(selectedDate \+ 'T12:00:00Z'\)/);
  assert.match(dailyPage, /\/register\?ref=pnm_daily_tournaments/);
  assert.match(dailyPage, /\/waitlist\/.*\?ref=pnm_daily_tournaments/);
});

test('Phase 33: venue detail SSR emits Commander SportsEvent JSON-LD and secondary claim CTA carries attribution', () => {
  const venuePage = read('pages/hub/venues/[id].js');
  const claimCard = read('src/components/poker-near-me/VenueOwnerClaimCard.jsx');

  assert.match(venuePage, /overrides\.commander_tournaments = (?:cmdTourneyRows|cleanCmdTourneys)/);
  assert.match(venuePage, /Array\.isArray\(venue\.commander_tournaments\)/);
  assert.match(claimCard, /&from=pnm_venue/);
  assert.match(claimCard, /target:\s*'commander_claim'/);
});
