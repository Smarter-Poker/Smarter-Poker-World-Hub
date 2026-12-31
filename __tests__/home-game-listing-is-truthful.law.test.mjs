// LAW (2026-12-30): a public Home Games page says only what the record or the host says.
//
// "Saturday Night Poker Club" read "25 Hosted" with three games the clock had closed and
// nobody checked in; every listing carried "100% Free Social Home Game, $0 Rake, No Online
// Wagering" that no host wrote; its FAQ named one of three games; and its citation snippets
// sent people to /research as an "Empirical Data Source". Each test below fails on that page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as seo from '../src/lib/home-games/homeGameSeo.mjs';
import * as listedRooms from '../src/lib/poker-near-me/listedRooms.mjs';
import { isPublicCanonicalVenue } from '../src/lib/poker-near-me/venueIntegrity.js';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const ts = require('typescript');
const at = (path) => new URL('../' + path, import.meta.url);
const read = (path) => readFileSync(at(path), 'utf8');
const walk = (path) => (statSync(at(path)).isDirectory() ? readdirSync(at(path)).flatMap((name) => walk(path + '/' + name)) : [path]);
const SOURCES = ['pages', 'src'].flatMap(walk).filter((file) => /\.(?:jsx?|mjs|tsx?)$/.test(file));
const withoutComments = (source) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/[^\n]*/g, '$1');

/** The real component, with its own imports answered by `doubles` or an empty component. */
function component(path, doubles = {}) {
  const js = ts.transpileModule(read(path), { compilerOptions: { jsx: 2, target: 9, module: 1, esModuleInterop: true } }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', 'React', js)((name) => {
    if (name === 'react') return React;
    if (name === 'next/link') return { __esModule: true, default: ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children) };
    const key = Object.keys(doubles).find((end) => name.endsWith(end));
    return key ? doubles[key] : { __esModule: true, default: () => null };
  }, module, module.exports, React);
  return module.exports;
}
const box = component('src/components/seo/CitationBacklinkBox.js', {
  'authorityLinkGraph.mjs': { copySource: async () => true, escapeHtml: (value) => value, spotSuffix: () => '',
    resolveEditorialDeskByPath: () => ({ href: '/authors', name: 'Desk' }) },
  'tool-guides.json': {}, 'toolMethods.mjs': { toolMethodFor: () => null }, 'reviewers.mjs': { reviewerForPath: () => null },
  'corrections.mjs': { correctionsFor: () => [], errorReportHref: () => '#' },
});

test('no page, API or library reads the stored games_hosted counter', () => {
  // The staff-only growth engine scores leads with it and shows it to nobody.
  const STAFF_ONLY = ['src/lib/growth/growthEventLifecycle.server.mjs'];
  // A column list is a quoted string naming games_hosted beside other columns.
  const selected = (source) => [...withoutComments(source).matchAll(/`[^`]*`|'[^'\n]*'|"[^"\n]*"/g)]
    .some(([text]) => /\bgames_hosted\b/.test(text) && text.includes(','));
  assert.equal(selected("db.select('id, games_hosted')"), true);
  assert.deepEqual(SOURCES.filter((file) => selected(read(file)) && !STAFF_ONLY.includes(file)), [],
    'read the proven count with withHostReliability (hostReliability.mjs)');
  // Functions and views that answer the counter are not a way around it.
  const answersCounter = /['"](?:search_home_groups_v2|search_poker_unified|get_poker_near_me_unified|get_home_group_public_detail|get_recommended_home_groups|mv_home_groups_trending|mv_active_poker_locations)['"]/;
  assert.deepEqual(SOURCES.filter((file) => answersCounter.test(withoutComments(read(file)))), []);
});

test('every screen hides a games hosted figure of zero, and no badge is built from the counter', () => {
  for (const file of ['pages/hub/home-games.js', 'pages/hub/home-games/[slug].js', 'pages/home-game/[code].js']) {
    const source = withoutComments(read(file));
    assert.match(source, /games_hosted > 0/, file);
    assert.doesNotMatch(source, /games_(?:hosted|last_90_days) \|\| 0/, file);
    // quality_score adds two points per counted game; it showed as "Trusted Host" and "New Host".
    assert.doesNotMatch(source, /quality_?score|(?:New|Trusted|Elite) Host'/i, file);
  }
  assert.doesNotMatch(read('pages/api/public/home-games/[slug]/vouch.js'), /quality_score/);
});

test('no Home Games page or shared component claims rake or legality for a host', () => {
  const files = ['pages/hub/home-games.js', 'pages/hub/home-games', 'pages/home-game', 'pages/embed/home-game', 'src/components/home-games']
    .flatMap(walk).filter((file) => SOURCES.includes(file) && !file.endsWith('host-guide.js'));
  // "Smarter.Poker Takes No Rake" is about us. "Host Guide & Zero-Rake Pledge" names a guide,
  // and the chip ledger's line describes our own tool.
  const allowed = /Smarter\.Poker Takes No Rake|Zero-Rake Pledge|Friendly Chip-Count Reconciliation Only\. No Payments, No Rake/g;
  const claims = files.flatMap((file) => (withoutComments(read(file)).replace(allowed, '')
    .match(/(?:zero|no|\$?0)[- ]rake|rake[- ]free|no online wagering|100% free social|verified (?:local )?host directly|browse verified/gi) || [])
    .map((claim) => `${file}: ${claim}`));
  assert.deepEqual(claims, []);
  // The words the shared panels, invitations and printed kits are built from.
  for (const file of ['phase3Supercharge', 'phase5Upgrades']) assert.doesNotMatch(withoutComments(read(`src/lib/home-games/${file}.mjs`)), /\brake\b/i, file);
});

const MIDWAY = { default_game_type: 'nlhe', default_stakes: '$1/$2', typical_buyin_min: 100, typical_buyin_max: 500, frequency: 'weekly',
  typical_day: 'monday,wednesday', typical_time: '19:00:00',
  settings: { tables: [{ game_type: 'nlhe', stakes: '$1/$2' }, { game_type: 'nlhe', stakes: '$2/$5' }, { game_type: 'plo', stakes: '$1/$2' }],
    schedule_summary: 'Every Monday And Wednesday, 7:00 PM' } };

test('the FAQ names every game, the schedule and the buy-in the host listed', () => {
  const faqs = seo.homeGameFaqs({ name: 'The Midway Club', place: 'Oak Lawn, IL', group: MIDWAY });
  const text = faqs.map((faq) => faq.answer).join(' ');
  for (const fact of ["No-Limit Hold'em $1/$2, No-Limit Hold'em $2/$5, Pot-Limit Omaha $1/$2", 'Every Monday And Wednesday, 7:00 PM', '$100 - $500', 'Oak Lawn, IL'])
    assert.ok(text.includes(fact), fact);
  const { settings, ...plain } = MIDWAY;
  assert.ok(settings);
  assert.match(seo.homeGameFaqs({ name: 'X', group: plain }).map((faq) => faq.answer).join(' '), /Hold'em \$1\/\$2\..*Weekly · Monday, Wednesday · 7:00 PM/);
});

test('a fact the host never gave is not asked or answered', () => {
  for (const group of [undefined, {}, { settings: { tables: [], tournaments: [] } }]) {
    const faqs = seo.homeGameFaqs({ name: 'New Room', place: '', group });
    assert.deepEqual(faqs.map((faq) => faq.question), ['How Do I Request A Seat At New Room?']);
  }
});

test('the page and its FAQPage markup use the same questions', () => {
  const page = read('pages/hub/home-games/[slug].js');
  assert.match(page, /return homeGameFaqs\(\{/);
  assert.match(page, /const faqs = buildHomeGameFaqs\(data\);/);
});

test('every citation snippet of a listing links to that listing and calls it a listing', () => {
  const url = 'https://smarter.poker/hub/home-games/the-midway-club';
  const html = renderToStaticMarkup(React.createElement(box.default, { title: 'The Midway Club On Smarter.Poker', canonicalUrl: url,
    summary: 'A Poker Home Game In Oak Lawn, IL.', kind: 'listing', badgeType: 'directory-listing', badgeLabel: 'Home Game Listing', badgeValue: 'Smarter.Poker' }));
  assert.doesNotMatch(html, /\/research|Empirical|benchmark|Research Division|techreport|Solve &amp; Verify|Maintained By/i);
  const snippets = [...html.matchAll(/<pre>([\s\S]*?)<\/pre>/g)].map((match) => match[1]);
  assert.equal(snippets.length, 11);
  for (const snippet of snippets) assert.ok(snippet.includes(url), snippet);
});

test('a page that leaves a fact out never falls back to calling itself research', () => {
  const { citationFacts } = box;
  // Three calculators pass only canonicalPath and were cited as /research.
  const tool = citationFacts({ title: 'ICM Calculator', canonicalPath: '/tools/icm-calculator' });
  assert.equal(tool.canonicalUrl, 'https://smarter.poker/tools/icm-calculator');
  assert.doesNotMatch(JSON.stringify(tool), /research|empirical|benchmark/i);
  assert.equal(citationFacts({ canonicalUrl: 'https://smarter.poker/research/plo' }).badgeLabel, 'Empirical Data Source');
  assert.equal(citationFacts({ title: 'No Address' }), null, 'no address, no snippets');
});

test('every caller of the citation box passes an address and only props it reads', () => {
  const known = new Set(['title', 'canonicalUrl', 'canonicalPath', 'badgeType', 'badgeLabel', 'badgeValue', 'summary', 'publishedYear', 'slug', 'doi', 'kind', 'ogImageUrl']);
  const problems = [];
  let calls = 0;
  for (const file of SOURCES) {
    const source = read(file);
    if (!source.includes('<CitationBacklinkBox')) continue;
    const visit = (node) => {
      if ((ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) && node.tagName.getText() === 'CitationBacklinkBox') {
        calls += 1;
        const names = node.attributes.properties.filter(ts.isJsxAttribute).map((attribute) => attribute.name.getText());
        for (const name of names) if (!known.has(name)) problems.push(`${file}: ${name}`);
        if (!names.includes('canonicalUrl') && !names.includes('canonicalPath')) problems.push(`${file}: no address`);
      }
      ts.forEachChild(node, visit);
    };
    visit(ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JSX));
  }
  assert.ok(calls > 100, `found ${calls}`);
  assert.deepEqual(problems, []);
});

test('a Home Game group has no public venue row, whoever made it visible', () => {
  const row = { id: 9, is_active: true, is_suppressed: false, canonical_venue_id: null, venue_type: 'poker_room' };
  assert.equal(isPublicCanonicalVenue(row), true); assert.equal(listedRooms.isPublicVenueRecord(row), true);
  for (const shadow of [{ ...row, venue_type: 'home_group' }, { ...row, home_group_id: 'g' }]) {
    assert.equal(isPublicCanonicalVenue(shadow), false); assert.equal(listedRooms.isPublicVenueRecord(shadow), false);
  }
  assert.match(read('pages/hub/venues/[id].js'), /if \(isHomeGroupVenue\(data\)\) \{\s*confirmedGone = true;/);
});

test('the directory keeps promotion folded: one host call, then closed panels', () => {
  const page = read('pages/hub/home-games.js');
  const below = page.slice(page.indexOf('className="hgd-below"'));
  assert.ok(below.length < page.length, 'found the content below the games');
  let depth = 0;
  const open = [];
  for (const [, close, name, rest] of below.matchAll(/<(\/?)([A-Z]\w*)\b((?:=>|[^>])*)>/g)) {
    if (name === 'MoreDetails') { depth += close ? -1 : 1; continue; }
    if (!depth && !close) open.push(name + (/\bcollapsed\b/.test(rest) ? ' collapsed' : ''));
  }
  assert.deepEqual([...new Set(open)], ['HostHomeGameButton', 'Link', 'HomeGameSeoFooterKit collapsed']);
  assert.match(read('pages/hub/home-games/[slug].js'), /<HomeGameSeoFooterKit\s+collapsed/);
});

test('a closed panel keeps its words and links in the HTML, on a 44 pixel row', () => {
  const Kit = component('src/components/home-games/HomeGameSeoFooterKit.jsx').default;
  const html = renderToStaticMarkup(React.createElement(Kit, { collapsed: true }));
  assert.match(html, /^<div[^>]*><details class="sd-more"><summary class="sd-more__title">/);
  assert.ok((html.match(/<a href="\/(?:club-commander|tools|hub|compare|guides|features)/g) || []).length > 30, 'the tool links are server rendered');
  assert.match(read('styles/tools-smarterdesign.css'), /\.sd-more > \.sd-more__title \{[^}]*min-height: 44px/);
});
