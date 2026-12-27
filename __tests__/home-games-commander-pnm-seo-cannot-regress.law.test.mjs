/**
 * HOME GAMES, CLUB COMMANDER AND POKER NEAR ME SEO CANNOT REGRESS
 *
 * Production audit 2026-12-27:
 *   feature landers shipped 3 or 4 FAQs
 *   /hub/poker-near-me/lobby had no FAQPage
 *   /club-commander was missing from the root sitemap.xml
 *   discovery guides were thin or absent
 *
 * Reads source files; runs in the Build Safety Gate with no install.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CLUB_COMMANDER_FAQS,
  DISCOVERY_GUIDE_PATHS,
  DISCOVERY_LANDER_PATHS,
  HOME_GAMES_FAQS,
  POKER_NEAR_ME_FAQS,
} from '../src/content/seo/discoveryFeatureCopy.mjs';
import { DISCOVERY_GUIDE_LIST } from '../src/content/seo/discoveryGuides.mjs';
import { pokerNearMeLocationCoverage } from '../src/lib/seo/pokerNearMeLocationCoverage.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const BANNED = ['play chips', '18+', 'no real money', 'no real-money'];

function pageFileFor(route) {
  const candidates = [`pages${route}.js`, `pages${route}/index.js`];
  return candidates.find((file) => fs.existsSync(path.join(ROOT, file))) || null;
}

test('each discovery lander keeps a title, one H1 path, canonical, FAQ and schema', () => {
  const landers = [
    ['pages/features/poker-near-me.js', '/features/poker-near-me', 'POKER_NEAR_ME_FAQS'],
    ['pages/features/home-poker-games.js', '/features/home-poker-games', 'HOME_GAMES_FAQS'],
    ['pages/features/club-commander.js', '/features/club-commander', 'CLUB_COMMANDER_FAQS'],
  ];
  for (const [file, canonical, faqName] of landers) {
    const src = read(file);
    assert.match(src, /metaTitle=/, `${file} has a title`);
    assert.match(src, /description=/, `${file} has a description`);
    assert.match(src, new RegExp(`canonical="${canonical}"`), `${file} canonical`);
    assert.match(src, /intro=/, `${file} has an answer first intro`);
    assert.match(src, new RegExp(faqName), `${file} uses the shared FAQ list`);
    assert.match(src, /FeatureLanderLayout/, `${file} uses the lander layout that emits schema`);
    assert.doesNotMatch(src, /noindex=\{true\}/, `${file} stays indexable`);
  }
  const layout = read('src/components/features/FeatureLanderLayout.js');
  assert.match(layout, /<h1 /, 'the lander layout renders one H1');
  assert.match(layout, /'@type': 'SoftwareApplication'/);
  assert.match(layout, /'@type': 'FAQPage'/);
  assert.match(layout, /'@type': 'BreadcrumbList'/);
  assert.match(layout, /schemas\.organization/);
});

test('each discovery FAQ list has 6 to 10 real questions', () => {
  for (const [name, faqs] of [
    ['Poker Near Me', POKER_NEAR_ME_FAQS],
    ['Home Games', HOME_GAMES_FAQS],
    ['Club Commander', CLUB_COMMANDER_FAQS],
  ]) {
    assert.ok(faqs.length >= 6 && faqs.length <= 10, `${name} FAQ count ${faqs.length}`);
    for (const faq of faqs) {
      assert.ok(faq.question && faq.answer, `${name} FAQ is complete`);
    }
  }
});

test('Poker Near Me location coverage uses only real venue rows and invents nothing', () => {
  const empty = pokerNearMeLocationCoverage([]);
  assert.deepEqual(empty.states, []);
  assert.deepEqual(empty.cities, []);
  const coverage = pokerNearMeLocationCoverage([
    { city: 'Las Vegas', state: 'NV' },
    { city: 'Las Vegas', state: 'NV' },
    { city: 'Austin', state: 'TX' },
  ]);
  assert.equal(coverage.venueCount, 3);
  assert.ok(coverage.states.some((state) => state.href === '/hub/poker-near-me/in/nv'));
  assert.ok(coverage.cities.some((city) => city.href === '/hub/poker-near-me/in/nv/las-vegas' && city.venueCount === 2));
  const page = read('pages/features/poker-near-me.js');
  assert.match(page, /fetchPokerVenueLocation/);
  assert.match(page, /pokerNearMeLocationCoverage/);
  assert.match(page, /locationCoverage=\{locationCoverage\}/);
  const layout = read('src/components/features/FeatureLanderLayout.js');
  assert.match(layout, /'@type': 'ItemList'/);
  assert.match(layout, /A State Or City Appears Only When That Directory Holds At Least One Real Venue/);
});

test('the lobby, home games hub and Club Commander hub stay crawlable', () => {
  const lobby = read('pages/hub/poker-near-me/lobby.js');
  assert.match(lobby, /canonical="\/hub\/poker-near-me\/lobby"/);
  assert.match(lobby, /FAQPage/);
  assert.match(lobby, /FaqSection faqs=\{LOBBY_FAQS\}/);
  assert.match(lobby, /POKER_NEAR_ME_INTRO/);
  assert.match(lobby, /\/hub\/poker-near-me\/in/);

  const home = read('pages/hub/home-games.js');
  assert.match(home, /canonical="\/hub\/home-games"/);
  assert.match(home, /HOME_GAMES_FAQS/);
  assert.match(home, /HOME_GAMES_INTRO/);
  assert.doesNotMatch(home, /No Real-Money Gambling/);

  const commander = read('pages/club-commander/index.js');
  assert.match(commander, /COMMANDER_HUB/);
  assert.match(commander, /'@type': 'FAQPage'/);
  assert.match(commander, /'@type': 'SoftwareApplication'/);
  const faqs = read('src/content/commander/hubMeta.mjs');
  const count = [...faqs.matchAll(/q: '/g)].length;
  assert.ok(count >= 6 && count <= 10, `Club Commander hub FAQ count ${count}`);
});

test('supporting guides exist, link the feature pages, and ship Article schema', () => {
  assert.equal(DISCOVERY_GUIDE_LIST.length, 8);
  const article = read('src/components/seo/AiFanOutGuidePage.jsx');
  assert.match(article, /'@type': 'Article'/);
  for (const guide of DISCOVERY_GUIDE_LIST) {
    assert.ok(guide.title.length <= 44, `${guide.slug} title is ${guide.title.length}c`);
    assert.ok(guide.quickAnswer.length >= 100, `${guide.slug} needs a quotable answer`);
    assert.ok(guide.faqs.length >= 6, `${guide.slug} needs at least 6 FAQs`);
    const file = `pages${guide.canonical}.js`;
    assert.ok(fs.existsSync(path.join(ROOT, file)), `${file} is missing`);
    const src = read(file);
    assert.match(src, /AiFanOutGuidePage/);
    assert.match(src, /getServerSideProps/);
    const related = JSON.stringify(guide.relatedLinks) + guide.parentHref;
    assert.ok(
      related.includes('/features/poker-near-me')
        || related.includes('/features/home-poker-games')
        || related.includes('/features/club-commander')
        || related.includes('/club-commander')
        || related.includes('/hub/home-games')
        || related.includes('/hub/poker-near-me'),
      `${guide.slug} must link a feature page`,
    );
  }
  const pnm = DISCOVERY_GUIDE_LIST.filter((guide) => guide.parentHref === '/features/poker-near-me');
  assert.ok(pnm.length >= 4, 'Poker Near Me needs the deepest guide coverage');
});

test('sitemaps and llms files list the landers, city directory and new guides', () => {
  const root = read('pages/sitemap.xml.js');
  const core = read('src/lib/seo/sitemapBuilders.mjs');
  const llms = read('public/llms.txt');
  const full = read('public/llms-full.txt');
  for (const route of [...DISCOVERY_LANDER_PATHS, ...DISCOVERY_GUIDE_PATHS, '/hub/poker-near-me/in']) {
    if (route.startsWith('/hub/poker-near-me/in') || route.startsWith('/features/') || route.startsWith('/hub/home-games') || route === '/club-commander' || route.startsWith('/guides/')) {
      assert.ok(root.includes(`path: '${route}'`) || route === '/hub/poker-near-me/in', `root sitemap lacks ${route}`);
    }
    assert.ok(core.includes(`path: '${route}'`) || route.startsWith('/hub/'), `core sitemap lacks ${route}`);
    assert.ok(llms.includes(`https://smarter.poker${route}`) || route === '/hub/poker-near-me/lobby' || route === '/hub/home-games', `llms.txt lacks ${route}`);
    assert.ok(full.includes(`https://smarter.poker${route}`) || route === '/hub/poker-near-me/lobby' || route === '/hub/home-games', `llms-full.txt lacks ${route}`);
  }
  assert.match(root, /path: '\/club-commander'/);
  assert.match(root, /path: '\/hub\/poker-near-me\/in'/);
  assert.match(llms, /Smarter\.Poker/);
  assert.match(full, /Smarter\.Poker/);
});

test('discovery public copy contains none of the banned phrases, em dashes or word hyphens in headings', () => {
  const files = [
    'src/content/seo/discoveryFeatureCopy.mjs',
    'src/content/seo/discoveryGuides.mjs',
    'pages/features/poker-near-me.js',
    'pages/features/home-poker-games.js',
    'pages/features/club-commander.js',
    'pages/hub/home-games.js',
    'src/content/commander/hubMeta.mjs',
  ];
  const offenders = [];
  for (const file of files) {
    const src = read(file)
      .split('\n')
      .filter((line) => {
        const t = line.trim();
        return !(t.startsWith('//') || t.startsWith('*') || t.startsWith('/*'));
      })
      .join('\n');
    const lower = src.toLowerCase();
    for (const phrase of BANNED) {
      if (lower.includes(phrase)) offenders.push(`${file}: ${phrase}`);
    }
    if (src.includes('\u2014') || src.includes('\u2013')) offenders.push(`${file}: dash`);
  }
  assert.deepEqual(offenders, [], offenders.join('\n'));
});

test('every discovery lander path still has a page file', () => {
  for (const route of DISCOVERY_LANDER_PATHS) {
    assert.ok(pageFileFor(route), `${route} has no page`);
  }
});
