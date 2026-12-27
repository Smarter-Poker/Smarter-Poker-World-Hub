/**
 * ROUND 2 HOME GAMES, CLUB COMMANDER AND POKER NEAR ME SEO CANNOT REGRESS
 *
 * Production audit 2026-12-27 after round 1:
 *   city pages used one generic description for every city
 *   venue claim CTA sent rooms to the embed builder, not the claim flow
 *   /hub/home-games HTML listed no public game links
 *   public opted in clubs had no crawlable directory
 *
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
const BANNED = ['play chips', '18+', 'no real money', 'no real-money'];

test('state and city pages build answer first intros from real venue rows only', () => {
  const empty = pokerNearMeLocationIntro({ city: 'Chicago', stateName: 'Illinois', stateCode: 'IL', venues: [] });
  assert.match(empty.intro, /Lists No Poker Rooms/);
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
  assert.match(page, /getServerSideProps/);
  assert.match(page, /publicHomeGameLinks/);
  assert.match(page, /\/hub\/home-games\/host/);
  assert.match(page, /Public Home Games/);
  const host = read('pages/hub/home-games/host.js');
  assert.match(host, /Host A Game/);
  assert.match(host, /FAQPage/);
  assert.match(read('pages/hub/home-games/[slug].js'), /'@type': 'Event'/);
  assert.deepEqual(publicHomeGameLinks([{ slug: 'saturday-night-poker-club', name: 'Saturday Night Poker Club', city: 'Las Vegas', state: 'NV' }])[0].href, '/hub/home-games/saturday-night-poker-club');
  assert.deepEqual(publicHomeGameLinks([]), []);
});

test('public club directory lists only opted in clubs and ships Organization schema', () => {
  assert.equal(isPublicDirectoryClub({ club_id: 1, name: 'Audit Club 1', is_public: true, status: 'active' }), false);
  assert.equal(isPublicDirectoryClub({ club_id: 25450, name: 'KINGS CLUB', is_public: true, is_private: false, status: 'active' }), true);
  assert.equal(isPublicDirectoryClub({ club_id: 2, name: 'Hidden Club', is_public: false, status: 'active' }), false);
  const index = read('pages/club-commander/clubs/index.js');
  const profile = read('pages/club-commander/clubs/[clubId].js');
  assert.match(index, /isPublicDirectoryClub/);
  assert.match(index, /'@type': 'ItemList'/);
  assert.match(profile, /'@type': 'Organization'/);
  assert.match(profile, /maybeSingle/);
  assert.match(read('pages/club-commander/vs-spreadsheets-and-group-chats.js'), /Spreadsheets And Group Chats/);
  assert.match(read('pages/club-commander/pricing-faq.js'), /FIRST_MONTH|facts\.answer|What Does Club Commander Cost/);
});

test('widgets page ships copy paste badges with a follow link back', () => {
  const widgets = read('pages/widgets.js');
  assert.match(widgets, /Find Us On Smarter\.Poker/);
  assert.match(widgets, /embed\/poker-venue/);
  assert.match(widgets, /embed\/home-game/);
  assert.doesNotMatch(widgets, /rel="nofollow"/);
  const embed = read('pages/embed/home-game/[slug].js');
  assert.match(embed, /Find Us On Smarter\.Poker/);
  assert.match(embed, /noindex, follow/);
});

test('round 2 URLs stay in sitemaps, llms files and IndexNow', () => {
  const root = read('pages/sitemap.xml.js');
  const core = read('src/lib/seo/sitemapBuilders.mjs');
  const llms = read('public/llms.txt');
  const full = read('public/llms-full.txt');
  const indexNow = read('scripts/seo/ping-indexnow.mjs');
  for (const route of ROUND2_DISCOVERY_PATHS) {
    assert.ok(root.includes(`path: '${route}'`) || route === '/hub/poker-near-me/claim-venue', `root sitemap lacks ${route}`);
    assert.ok(core.includes(`path: '${route}'`), `core sitemap lacks ${route}`);
    assert.ok(llms.includes(`https://smarter.poker${route}`), `llms.txt lacks ${route}`);
    assert.ok(full.includes(`https://smarter.poker${route}`), `llms-full.txt lacks ${route}`);
    assert.ok(indexNow.includes(`'${route}'`), `IndexNow lacks ${route}`);
  }
  assert.match(llms, /500\+ Free Diamonds|Host A Game/);
  assert.equal(SIGNUP_DIAMONDS_SENTENCE, 'Every Player Gets 500+ Free Diamonds When They Sign Up.');
});

test('round 2 public copy avoids banned phrases and dash characters', () => {
  const files = [
    'pages/widgets.js',
    'pages/hub/home-games/host.js',
    'pages/club-commander/clubs/index.js',
    'pages/club-commander/vs-spreadsheets-and-group-chats.js',
    'pages/club-commander/pricing-faq.js',
    'src/lib/seo/pokerNearMeLocationIntro.mjs',
    'src/components/seo/Round2PublicPage.js',
  ];
  const offenders = [];
  for (const file of files) {
    const src = read(file);
    const lower = src.toLowerCase();
    for (const phrase of BANNED) {
      if (lower.includes(phrase)) offenders.push(`${file}: ${phrase}`);
    }
    if (src.includes('\u2014') || src.includes('\u2013')) offenders.push(`${file}: dash`);
  }
  assert.deepEqual(offenders, []);
});
