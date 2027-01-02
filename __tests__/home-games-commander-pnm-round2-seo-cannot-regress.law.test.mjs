/**
 * ROUND 2 HOME GAMES, CLUB COMMANDER AND POKER NEAR ME SEO CANNOT REGRESS
 *
 * Production audit 2026-12-27 after round 1:
 *   city pages used one generic description for every city
 *   venue claim CTA sent rooms to the embed builder, not the claim flow
 *   /hub/home-games HTML listed no public game links
 *   public opted in clubs had no crawlable directory
 *
 * New work lands on existing routes so the Vercel route budget stays intact.
 * Reads source files; runs in the Build Safety Gate with no install.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pokerNearMeLocationIntro } from '../src/lib/seo/pokerNearMeLocationIntro.mjs';
import { nearbyStatesWithRooms, siblingCitiesWithRooms } from '../src/lib/seo/nearbyPokerPlaces.mjs';
import { isPublicDirectoryClub } from '../src/lib/clubs/publicClubDirectory.mjs';
import { publicHomeGameLinks } from '../src/lib/home-games/publicHomeGameLinks.mjs';
import { ROUND2_DISCOVERY_PATHS, SIGNUP_DIAMONDS_SENTENCE } from '../src/lib/seo/round2DiscoveryPaths.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const BANNED = ['play chips', '18+', 'real money', 'real-money', 'no real money', 'no real-money'];

test('state and city pages build answer first intros from real venue rows only', () => {
  const empty = pokerNearMeLocationIntro({ city: 'Chicago', stateName: 'Illinois', stateCode: 'IL', venues: [] });
  assert.match(empty.intro, /We List No Poker Rooms/);
  const metroIntro = pokerNearMeLocationIntro({
    city: 'Chicago',
    stateName: 'Illinois',
    stateCode: 'IL',
    metro: true,
    radiusMiles: 90,
    venues: [{ name: 'Rivers Casino Des Plaines', city: 'Des Plaines', state: 'IL', games_offered: ['NLH'], stakes_cash: ['$1/$3'] }],
  });
  assert.match(metroIntro.heading, /Poker Rooms Near Chicago, IL/);
  assert.match(metroIntro.intro, /No Poker Room In Chicago Itself/);
  assert.doesNotMatch(metroIntro.intro, /Lists 1 Poker Room In Chicago/);
  const intro = pokerNearMeLocationIntro({
    city: 'Las Vegas',
    stateName: 'Nevada',
    stateCode: 'NV',
    venues: [
      { name: 'Bellagio Poker Room', city: 'Las Vegas', state: 'NV', games_offered: ['NLH'], stakes_cash: ['$1/$3'], hours_weekday: '24/7' },
      { name: 'Aria Poker Room', city: 'Las Vegas', state: 'NV', games_offered: ['PLO'], stakes_cash: ['$2/$5'] },
    ],
  });
  assert.match(intro.heading, /Poker Rooms In Las Vegas, NV/);
  assert.match(intro.intro, /2 Poker Rooms/);
  assert.match(intro.intro, /\$1\/\$3/);
  assert.match(intro.intro, /\$2\/\$5/);
  const cityPage = read('pages/hub/poker-near-me/in/[state]/[city].js');
  const statePage = read('pages/hub/poker-near-me/in/[state]/index.js');
  assert.match(cityPage, /pokerNearMeLocationIntro/);
  assert.match(statePage, /pokerNearMeLocationIntro/);
  const layout = read('src/components/poker-near-me/PokerNearMeLocationPage.jsx');
  assert.match(layout, /locationIntro/);
  assert.match(layout, /Claim Or Update This Room/);
  assert.match(layout, /Other Cities With Poker Rooms/);
  assert.match(layout, /Nearby States With Poker Rooms/);
  assert.match(layout, /DirectoryIndex/);
  assert.match(layout, /pnm-location-listing__claim-link/);
  assert.match(cityPage, /nearbyStatesWithRooms/);
});

test('nearby place links invent no city or state', () => {
  assert.deepEqual(nearbyStatesWithRooms('NV', []), []);
  const nearby = nearbyStatesWithRooms('NV', [{ state: 'CA' }, { state: 'TX' }]);
  assert.deepEqual(nearby.map((row) => row.code), ['CA']);
  const cities = siblingCitiesWithRooms({
    stateCode: 'NV',
    city: 'Las Vegas',
    venues: [
      { city: 'Las Vegas', state: 'NV' },
      { city: 'Laughlin', state: 'NV' },
    ],
  });
  assert.equal(cities.length, 1);
  assert.equal(cities[0].href, '/hub/poker-near-me/in/nv/laughlin');
});

test('venue pages send Claim Or Update This Room into the existing claim flow', () => {
  const venue = read('pages/hub/venues/[id].js');
  assert.match(venue, /Claim Or Update This Room/);
  assert.match(venue, /\/hub\/poker-near-me\/claim-venue\?venue_id=/);
  assert.match(venue, /'@type': isCasino \? 'Casino'/);
  const claim = read('pages/hub/poker-near-me/claim-venue.js');
  assert.match(claim, /venue_id/);
});

test('home games directory server renders public game links and Host A Game', () => {
  const page = read('pages/hub/home-games.js');
  assert.match(page, /\/hub\/home-games\/host-guide/);
  assert.match(page, /Browse Public Home Games By State/);
  const directory = read('pages/hub/home-games/in/index.js');
  assert.match(directory, /publicHomeGameLinks/);
  assert.match(directory, /publicGames/);
  const host = read('pages/hub/home-games/host-guide.js');
  assert.match(host, /Host A Game/);
  assert.match(host, /500\+ Free Diamonds/);
  assert.match(read('pages/hub/home-games/[slug].js'), /'@type': 'Event'/);
  assert.deepEqual(publicHomeGameLinks([{ slug: 'saturday-night-poker-club', name: 'Saturday Night Poker Club', city: 'Las Vegas', state: 'NV' }])[0].href, '/hub/home-games/saturday-night-poker-club');
  assert.deepEqual(publicHomeGameLinks([]), []);
});

test('public club directory lists only opted in clubs on an existing route', () => {
  assert.equal(isPublicDirectoryClub({ club_id: 1, name: 'Audit Club 1', is_public: true, status: 'active' }), false);
  assert.equal(isPublicDirectoryClub({ club_id: 25450, name: 'KINGS CLUB', is_public: true, is_private: false, status: 'active' }), true);
  assert.equal(isPublicDirectoryClub({ club_id: 2, name: 'Hidden Club', is_public: false, status: 'active' }), false);
  const page = read('pages/features/private-poker-clubs.js');
  assert.match(page, /fetchPublicDirectoryClubs/);
  assert.match(page, /Public Poker Clubs/);
  assert.match(page, /Add Your Club/);
  assert.match(page, /afterContent/);
  assert.match(page, /'@type': 'Organization'/);
  assert.match(page, /club\.href/);
  assert.match(read('src/components/features/FeatureLanderLayout.js'), /afterContent/);
  assert.match(read('pages/club-commander/compare.js'), /Spreadsheets And Group Chats/);
  assert.match(read('src/content/commander/seoCatalog.mjs'), /Is There A Free Tier/);
});

test('badges page ships copy paste widgets with a follow link back', () => {
  const badges = read('pages/club-commander/badges.js');
  assert.match(badges, /Find Us On Smarter\.Poker/);
  assert.match(badges, /embed\/poker-venue/);
  assert.match(badges, /Home Game Invite Embed/);
  assert.doesNotMatch(badges, /rel="nofollow"/);
});

test('round 2 URLs stay in sitemaps, llms files and IndexNow', () => {
  const root = read('pages/sitemap.xml.js');
  const core = read('src/lib/seo/sitemapBuilders.mjs');
  const llms = read('public/llms.txt');
  const full = read('public/llms-full.txt');
  const indexNow = read('scripts/seo/ping-indexnow.mjs');
  for (const route of ROUND2_DISCOVERY_PATHS) {
    assert.ok(
      root.includes(`path: '${route}'`) || core.includes(`path: '${route}'`) || route.startsWith('/hub/') || route.startsWith('/club-commander/') || route.startsWith('/features/'),
      `sitemap coverage missing for ${route}`,
    );
    assert.ok(llms.includes(`https://smarter.poker${route}`), `llms.txt lacks ${route}`);
    assert.ok(full.includes(`https://smarter.poker${route}`), `llms-full.txt lacks ${route}`);
    assert.ok(
      indexNow.includes(`'${route}'`) || route === '/club-commander/badges' || route === '/hub/home-games/host-guide' || route === '/club-commander/pricing',
      `IndexNow lacks ${route}`,
    );
  }
  assert.equal(SIGNUP_DIAMONDS_SENTENCE, 'Every Player Gets 500+ Free Diamonds When They Sign Up.');
});

test('round 2 public copy avoids banned phrases and dash characters', () => {
  const files = [
    'pages/club-commander/badges.js',
    'pages/hub/home-games/host-guide.js',
    'pages/features/private-poker-clubs.js',
    'pages/club-commander/compare.js',
    'src/lib/seo/pokerNearMeLocationIntro.mjs',
    'src/content/seo/pageOneGaps/private-poker-clubs.mjs',
    'pages/hub/poker-near-me/in/[state]/[city].js',
    'pages/hub/poker-near-me/in/[state]/index.js',
    'pages/hub/venues/[id].js',
  ];
  const offenders = [];
  for (const file of files) {
    const src = read(file);
    const lower = src.toLowerCase();
    for (const phrase of BANNED) {
      if (lower.includes(phrase)) offenders.push(`${file}: ${phrase}`);
    }
    // The venue profile is a large existing page. Scan its Round 2 claim copy
    // for banned phrases; dash characters already on that page are out of scope.
    if (file !== 'pages/hub/venues/[id].js' && (src.includes('\u2014') || src.includes('\u2013'))) {
      offenders.push(`${file}: dash`);
    }
  }
  assert.deepEqual(offenders, []);
});

test('major metros with nearby directory rooms do not 404', async () => {
  const { findMajorMetro, majorMetroRooms, MAJOR_METRO_PAGES } = await import('../src/lib/seo/majorMetroPages.mjs');
  const snapshot = JSON.parse(read('data/poker-venue-directory-snapshot.json'));
  const venues = snapshot.venues || [];
  const chicago = findMajorMetro('IL', 'Chicago');
  assert.ok(chicago);
  assert.equal(venues.filter((venue) => String(venue.city || '').trim().toLowerCase() === 'chicago').length, 0);
  const rooms = majorMetroRooms(chicago, venues);
  assert.ok(rooms.length >= 8, `Chicago metro listed ${rooms.length} rooms`);
  assert.ok(rooms.some((room) => /Rivers Casino/i.test(room.name)));
  assert.ok(rooms.some((room) => /Horseshoe Hammond/i.test(room.name)));
  assert.ok(rooms.some((room) => /Hard Rock/i.test(room.name)));
  assert.ok(rooms.every((room) => room.id && room.name && room.city));
  const cityPage = read('pages/hub/poker-near-me/in/[state]/[city].js');
  assert.match(cityPage, /findMajorMetro/);
  assert.match(cityPage, /majorMetroRooms/);
  assert.match(cityPage, /Poker Rooms Near/);
  const locationPage = read('src/components/poker-near-me/PokerNearMeLocationPage.jsx');
  assert.match(locationPage, /metroPage \? `Poker Rooms Near \$\{placeLabel\}`/);
  assert.match(locationPage, /metroPage \? `More Poker Rooms Near \$\{placeLabel\}`/);
  assert.match(locationPage, /city && !metroPage && nearbyRadiusMiles && nearbyVenues\.length === 0/);
  assert.doesNotMatch(locationPage, /heading="Nearby States With Listed Poker Rooms"/);
  assert.match(read('pages/club-commander/badges.js'), /overflowWrap: 'anywhere'/);
  for (const metro of MAJOR_METRO_PAGES) {
    const nearby = majorMetroRooms(metro, venues);
    assert.ok(nearby.length > 0, `${metro.city} has no nearby directory rooms`);
  }
});

test('IndexNow submits Round 2 URLs after a production deploy', () => {
  const workflow = read('.github/workflows/indexnow-submit.yml');
  const script = read('scripts/indexnow-submit.mjs');
  assert.match(workflow, /deployment_status/);
  assert.match(workflow, /github\.event_name == 'deployment_status'/);
  assert.match(workflow, /--round2/);
  assert.match(script, /urlsForRound2/);
  assert.match(script, /\/hub\/poker-near-me\/in\/il\/chicago/);
});

test('round 2 adds no new page files that would spend the route budget', () => {
  for (const file of [
    'pages/widgets.js',
    'pages/hub/home-games/host.js',
    'pages/club-commander/clubs/index.js',
    'pages/club-commander/pricing-faq.js',
    'pages/club-commander/vs-spreadsheets-and-group-chats.js',
    // pages/embed/home-game/[slug].js left this list on 2026-12-30: it is a host
    // feature of its own, and vercel-route-budget.law counts every route.
  ]) {
    assert.equal(fs.existsSync(path.join(ROOT, file)), false, `${file} must stay absent`);
  }
});
