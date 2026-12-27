/**
 * Round 3 organic pages cannot regress.
 * Data shaping, copy rules, sitemap/llms/IndexNow wiring, and page SEO tags.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isPublicDirectoryClub } from '../src/lib/clubs/publicClubDirectory.mjs';
import {
  findPublicClubBySlug,
  publicClubJsonLd,
  publicClubProfile,
  publicClubSlug,
} from '../src/lib/clubs/publicClubProfile.mjs';
import { rankPokerCitiesByVenueCount, statesWithPokerRooms } from '../src/lib/seo/topPokerCities.mjs';
import {
  cityFaqExtras,
  homeGamesInCity,
} from '../src/lib/seo/cityPageExtras.mjs';
import {
  weekendEventJsonLd,
  weekendPageContent,
} from '../src/lib/seo/weekendTournamentPages.mjs';
import { ROUND3_COMPARE_PATHS, ROUND3_STATIC_PATHS } from '../src/lib/seo/round3DiscoveryPaths.mjs';
import { ROUND3_COMPARE_PAGES, getRound3ComparePage, round3CompareJsonLd } from '../src/content/compare/round3Pages.mjs';
import { visibleCopyIssues } from '../src/lib/seo/round3Copy.mjs';
import { buildLocationPaaQuestions } from '../src/lib/seo/locationAeo.mjs';
import { buildRound3WeekendSitemapUrls } from '../src/lib/seo/sitemapBuilders.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const kings = {
  club_id: 25450,
  name: 'KINGS CLUB',
  slug: 'kings-club',
  description: 'Welcome',
  member_count: 590,
  table_count: 33,
  game_types: ['NLH'],
  is_public: true,
  is_private: false,
  status: 'active',
};

test('only opted in real clubs get a public profile, and private fields stay off the page', () => {
  assert.equal(isPublicDirectoryClub({ ...kings, is_public: false }), false);
  assert.equal(isPublicDirectoryClub({ club_id: 1, name: 'Audit Club 1', is_public: true, status: 'active' }), false);
  const profile = publicClubProfile(kings);
  assert.equal(profile.href, '/hub/poker-clubs/kings-club');
  assert.equal(profile.memberCount, 590);
  assert.equal(profile.chip_treasury, undefined);
  assert.equal(publicClubSlug(kings), 'kings-club');
  assert.equal(findPublicClubBySlug([kings], 'kings-club').club_id, 25450);
  const json = publicClubJsonLd(profile, 'https://smarter.poker/hub/poker-clubs/kings-club');
  assert.equal(json['@type'], 'Organization');
  assert.equal(json.url, 'https://smarter.poker/hub/poker-clubs/kings-club');
});

test('top cities rank by real venue count and keep Chicago as a metro page', () => {
  const venues = [
    { id: 1, name: 'A', city: 'Las Vegas', state: 'NV', venue_type: 'casino' },
    { id: 2, name: 'B', city: 'Las Vegas', state: 'NV', venue_type: 'casino' },
    { id: 3, name: 'C', city: 'Houston', state: 'TX', venue_type: 'card_room' },
    { id: 4, name: 'Rivers Casino Des Plaines', city: 'Des Plaines', state: 'IL', venue_type: 'casino', latitude: 42.033, longitude: -87.900 },
  ];
  const ranked = rankPokerCitiesByVenueCount(venues, { limit: 50 });
  assert.equal(ranked[0].city, 'Las Vegas');
  assert.equal(ranked[0].venueCount, 2);
  assert.ok(ranked.some((row) => row.city === 'Chicago' && row.metro));
  assert.deepEqual(statesWithPokerRooms(venues), ['IL', 'NV', 'TX']);
  const weekend = buildRound3WeekendSitemapUrls(venues).map((row) => row.path);
  assert.ok(weekend.includes('/hub/poker-near-me/in/nv/las-vegas/this-weekend'));
  assert.ok(weekend.includes('/hub/poker-near-me/in/nv/tournaments/this-weekend'));
});

test('weekend pages stay useful when this weekend is empty, and Event JSON-LD needs a real start', () => {
  const empty = weekendPageContent({ weekendRows: [], upcomingRows: [], rooms: [{ id: 1, name: 'Room' }] });
  assert.equal(empty.mode, 'rooms');
  const upcoming = weekendPageContent({
    weekendRows: [],
    upcomingRows: [{ tournament_name: 'Nightly', venue_name: 'Room', event_date: '2026-12-30', venue_id: 1 }],
    rooms: [],
  });
  assert.equal(upcoming.mode, 'upcoming');
  const events = weekendEventJsonLd([
    { tournament_name: 'Nightly', venue_name: 'Room', event_date: '2026-12-27', start_time: '7:00 PM', venue_id: 9, buy_in: 60 },
    { tournament_name: 'No Date', venue_name: 'Room', venue_id: 9 },
  ], 'https://smarter.poker/hub/poker-near-me/in/nv/las-vegas/this-weekend');
  assert.equal(events.length, 1);
  assert.equal(events[0]['@type'], 'Event');
  assert.equal(events[0].offers.price, 60);
  const noBuyIn = weekendEventJsonLd([
    { tournament_name: 'Nightly', venue_name: 'Room', event_date: '2026-12-27', venue_id: 9, buy_in: null },
  ], 'https://smarter.poker/x');
  assert.equal(noBuyIn[0].offers, undefined);
});

test('city extras hide home game streets and list only matching public games', () => {
  const games = homeGamesInCity([
    { slug: 'saturday-night-poker-club', name: 'Saturday Night Poker Club', location_city: 'Las Vegas', location_state: 'NV' },
    { slug: 'the-midway-club', name: 'The Midway Club', location_city: 'Oak Lawn', location_state: 'IL' },
  ], { state: 'NV', city: 'Las Vegas' });
  assert.equal(games.length, 1);
  assert.equal(games[0].href, '/hub/home-games/saturday-night-poker-club');
  const faqs = cityFaqExtras({ city: 'Chicago', stateName: 'Illinois', homeGames: [], clubs: [{ name: 'KINGS CLUB' }], weekendCount: 0, metro: true });
  assert.match(faqs.find((item) => item.question.includes('City Itself')).answer, /No Poker Room In Chicago Itself/);
});

test('Chicago FAQ no longer claims rooms sit in the city itself', () => {
  const questions = buildLocationPaaQuestions({
    city: 'Chicago',
    stateName: 'Illinois',
    stateCode: 'IL',
    venueCount: 13,
    metro: true,
    radiusMiles: 90,
    topVenues: [{ name: 'Rivers Casino Des Plaines' }],
  });
  assert.match(questions[0].answer, /No Poker Room In Chicago Itself/);
  assert.doesNotMatch(questions[0].answer, /Listed Poker Rooms In Chicago, Illinois/);
});

test('round 3 compare pages cite published facts and keep FAQ JSON-LD', () => {
  assert.equal(ROUND3_COMPARE_PAGES.length, 5);
  for (const pathName of ROUND3_COMPARE_PATHS) {
    const slug = pathName.replace('/compare/', '');
    const page = getRound3ComparePage(slug);
    assert.ok(page, slug);
    assert.ok(page.faqs.length >= 3, slug);
    const json = round3CompareJsonLd(page);
    assert.ok(json.some((node) => node['@type'] === 'FAQPage'));
    assert.ok(json.some((node) => node['@type'] === 'Article'));
    for (const text of [page.title, page.h1, page.description, page.summary, ...page.faqs.flatMap((item) => [item.q, item.a])]) {
      assert.deepEqual(visibleCopyIssues(text), [], `${slug}: ${text}`);
    }
  }
});

test('new pages carry title, description, canonical, JSON-LD, and sitemap wiring', () => {
  const files = [
    'pages/hub/poker-clubs/index.js',
    'pages/hub/poker-clubs/[slug].js',
    'pages/compare/[slug].js',
    'pages/hub/poker-near-me/in/[state]/[city]/this-weekend.js',
    'pages/hub/poker-near-me/in/[state]/tournaments/[intent].js',
    'pages/hub/home-games/[slug].js',
    'pages/hub/poker-near-me/in/[state]/[city].js',
  ];
  for (const file of files) {
    const src = read(file);
    assert.match(src, /SEOHead|Round3PublicShell|Round3ComparePage|PokerNearMeLocationPage|PokerNearMeIntentPage/, file);
    assert.match(src, /canonical|Round3ComparePage/, file);
    assert.match(src, /description|Round3ComparePage/, file);
  }
  assert.match(read('pages/hub/poker-clubs/[slug].js'), /application\/ld\+json|jsonLd/);
  assert.match(read('pages/hub/poker-near-me/in/[state]/[city]/this-weekend.js'), /getStaticProps/);
  assert.match(read('pages/hub/poker-near-me/in/[state]/[city]/this-weekend.js'), /revalidate/);
  assert.match(read('pages/hub/poker-near-me/in/[state]/tournaments/[intent].js'), /loadWeekendTournamentPage/);
  assert.match(read('pages/compare/[slug].js'), /ROUND3_COMPARE_PATHS/);
  assert.match(read('src/lib/seo/sitemapBuilders.mjs'), /ROUND3_COMPARE_PATHS/);
  assert.match(read('pages/sitemap.xml.js'), /\/compare\/clubgg-vs-smarter-poker/);
  assert.match(read('pages/sitemap-venues.xml.js'), /buildPublicClubSitemapUrls/);
  assert.match(read('pages/sitemap-venues.xml.js'), /buildRound3WeekendSitemapUrls/);
  const llms = read('public/llms.txt');
  const full = read('public/llms-full.txt');
  const indexNow = read('scripts/seo/ping-indexnow.mjs');
  for (const route of ROUND3_STATIC_PATHS) {
    assert.ok(llms.includes(`https://smarter.poker${route}`), `llms.txt lacks ${route}`);
    assert.ok(full.includes(`https://smarter.poker${route}`), `llms-full.txt lacks ${route}`);
    assert.ok(indexNow.includes(`'${route}'`), `IndexNow lacks ${route}`);
  }
});

test('home game public pages send signed out players to signup and keep city state only', () => {
  const src = read('pages/hub/home-games/[slug].js');
  assert.match(src, /Sign Up To Request A Seat/);
  assert.match(src, /\/auth\/signup\?redirect=/);
  assert.match(src, /addressLocality: page.city/);
  assert.doesNotMatch(src, /streetAddress: page\./);
});
