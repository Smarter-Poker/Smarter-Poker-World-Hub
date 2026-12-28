/**
 * ONE PAGE PER SEARCH (2026-12-23).
 *
 * What broke: nine searches had two of our pages each. "Best GTO Poker
 * Trainers" was answered by /compare/best-gto-poker-trainers (2026) and by
 * /compare/best-free-gto-poker-trainers-2027; "Best Poker Players Of All Time"
 * was the title of two pages under /learn; Club Commander Vs Bravo had an
 * address under /compare and another under /club-commander. Each pair split
 * its links and rankings, and could state two different facts.
 *
 * Why: every wave of pages was added beside the last one. The only guard,
 * two-pages-never-share-a-title, compares literal strings in page files, so a
 * year, "Free" or "Ranked", or a title held in a content module, was enough to
 * get past it.
 *
 * The law, over every page under /compare, /club-commander, /features,
 * /guides, /learn and /poker-rooms:
 *   1. two pages may not target the same normalised intent unless the pair is
 *      in REVIEWED with the reason they answer different searches
 *   2. a merged address stays merged: no page, no sitemap entry, no link, one
 *      permanent hop for it and for its .md twin
 *   3. no redirect in next.config.js or vercel.json lands on another redirect
 *   4. what the merged comparison said is still printed by the page that took
 *      its address
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import Module, { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import {
  CARRIED_COMPARISONS,
  COMPARE_PAGES,
  comparePath,
  pageBlocks,
  relatedComparisons,
} from '../src/content/compare/pages.js';
import { COMMANDER_PAGES } from '../src/content/commander/seoCatalog.mjs';
import { COMMANDER_HUB } from '../src/content/commander/hubMeta.mjs';
import { AI_FANOUT_WAVE1_GUIDES } from '../src/content/seo/aiFanOutWave1Guides.mjs';
import { AI_FANOUT_WAVE2_GUIDES } from '../src/content/seo/aiFanOutWave2Guides.mjs';
import * as wave3 from '../src/content/seo/aiFanOutWave3Guides.mjs';
import { LESSONS } from '../src/content/learn/lessons.js';
import { POKER_FORMULAS } from '../src/content/learn/formulas.js';
import { TOURNAMENT_STAGES } from '../src/content/learn/tournamentStages.js';
import { POKER_LEAKS } from '../src/content/learn/leaks.js';
import { HUD_STATS } from '../src/content/learn/hudStats.js';
import { BOARD_TEXTURES } from '../src/content/learn/boardTextures.js';
import { POKER_POSITIONS } from '../src/content/learn/positions.js';
import { PLAYER_ARCHETYPES } from '../src/content/learn/playerTypes.js';
import { POKER_STAKES } from '../src/content/learn/stakes.js';
import { POKER_ROADMAPS } from '../src/content/learn/roadmaps.js';
import { listGuideRoutes, loadGuide } from '../src/lib/guides/content.mjs';
import { AUTHORITY_PAGES, GLOSSARY_PAGES, STATIC_PAGES } from '../src/lib/seo/sitemapBuilders.mjs';
import { carriedComparisonFor, carriedComparisonMarkdown } from '../src/lib/seo/carriedComparison.mjs';
import mergedPages from '../src/lib/seo/mergedPages.js';
import { extractLinks } from '../scripts/ci/check-internal-links.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const require = createRequire(import.meta.url);
const { pathToRegexp } = require('next/dist/compiled/path-to-regexp');
const { MERGED_PAGES, liveAddress, mergedPageFor } = mergedPages;

// ─── The pages and what each one is about ──────────────────────────────────

const SCANNED = ['compare', 'club-commander', 'features', 'guides', 'learn', 'poker-rooms'];

function walk(dir) {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const rel = `${dir}/${entry.name}`;
    return entry.isDirectory() ? walk(rel) : [rel];
  });
}

/** The title and h1 a page file writes itself. */
function labelsInFile(src) {
  const constant = (name) => name && src.match(new RegExp(`const ${name}\\s*=\\s*(['"\`])([\\s\\S]*?)\\1`))?.[2];
  const at = src.indexOf('<SEOHead');
  const head = at < 0 ? '' : src.slice(at, at + 900);
  const h1 = src.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1]
    .replace(/<[^>]+>|\{[^}]*\}/g, ' ').replace(/&amp;/g, '&').replace(/&[a-z]+;/g, "'").trim();
  return [
    head.match(/title="([^"]+)"/)?.[1] || constant(head.match(/title=\{(\w+)\}/)?.[1]),
    src.match(/<FeatureLanderLayout[\s\S]{0,300}?title="([^"]+)"/)?.[1],
    src.match(/\bmetaTitle[:=]\s*['"]([^'"]+)/)?.[1],
    h1,
  ].filter(Boolean);
}

function inventory() {
  const pages = new Map();
  const add = (route, ...labels) => pages.set(route, [...new Set([...(pages.get(route) || []), ...labels.filter(Boolean)])]);
  for (const p of COMPARE_PAGES) add(comparePath(p.slug), p.title, p.h1);
  const wave3Guides = Object.values(wave3).find((value) => value && typeof value === 'object' && !Array.isArray(value));
  for (const guides of [AI_FANOUT_WAVE1_GUIDES, AI_FANOUT_WAVE2_GUIDES, wave3Guides]) {
    for (const g of Object.values(guides)) add(g.canonical, g.title, g.heading);
  }
  add('/club-commander', COMMANDER_HUB.title, COMMANDER_HUB.heading);
  for (const p of COMMANDER_PAGES) add(`/club-commander/${p.slug}`, p.title, p.heading);
  for (const l of LESSONS) add(`/learn/${l.slug}`, l.title, l.metaTitle);
  for (const [base, list] of Object.entries({
    formulas: POKER_FORMULAS,
    'tournament-stages': TOURNAMENT_STAGES,
    leaks: POKER_LEAKS,
    'hud-stats': HUD_STATS,
    'board-textures': BOARD_TEXTURES,
    positions: POKER_POSITIONS,
    'player-types': PLAYER_ARCHETYPES,
    stakes: POKER_STAKES,
    roadmaps: POKER_ROADMAPS,
  })) {
    for (const item of list) add(`/learn/${base}/${item.slug}`, item.title, item.h1);
  }
  // The Spanish guides answer Spanish searches.
  for (const { route, file } of listGuideRoutes()) if (!route.startsWith('/guides/es')) add(route, loadGuide(file).title);
  for (const file of SCANNED.flatMap((dir) => walk(`pages/${dir}`))) {
    if (file.includes('[')) continue; // built from the modules above
    const src = read(file);
    if (/<SEOHead[\s\S]{0,900}?\bnoindex(?:\s|=\{true\})/.test(src)) continue;
    add(`/${file.slice('pages/'.length).replace(/(?:\/index)?\.jsx?$/, '')}`, ...labelsInFile(src));
  }
  return pages;
}

// ─── What a title is asking ────────────────────────────────────────────────

// Words that dress a title without changing the search behind it.
const DRESSING = new Set((
  'a an the for in of and or to with your you how do i is are what when on by at from '
  + 'best free top 10 ranked ranking guide complete official full online app compared comparison '
  + 'us major made simple explained play'
).split(' '));

function intentOf(title) {
  const words = title.toLowerCase()
    .replace(/pokeratlas tablecaptain/g, 'tablecaptain')
    .replace(/smarter\.poker/g, 'smarterpoker')
    .replace(/u\.s\./g, 'us')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b20\d\d\b/g, ' ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9$%+]+/g, ' ')
    .trim()
    .split(' ')
    .map((word) => (word.length > 2 && !word.endsWith('ss') ? word.replace(/s$/, '') : word))
    .filter((word) => word && !DRESSING.has(word));
  return new Set(words);
}

/** 1 when two pages ask the same thing; the closest pair of their labels counts. */
function closeness(labelsA, labelsB) {
  let best = 0;
  for (const a of labelsA) {
    for (const b of labelsB) {
      const shared = [...a].filter((word) => b.has(word)).length;
      if (shared) best = Math.max(best, shared / (a.size + b.size - shared));
    }
  }
  return best;
}

// Two thirds of the words shared is close enough to need a person's decision:
// it is where "Free Poker Apps With Friends" meets "Free Poker Clubs With Friends".
const TOO_CLOSE = 0.66;

// ─── Pairs a person read and kept ──────────────────────────────────────────

const REVIEWED = [
  ['/compare/best-poker-club-apps', '/compare/best-free-online-poker-clubs-with-friends', 'Club platforms compared for someone who will run a club (unions, club fees, makers), not a free game among friends.'],
  ['/compare/how-to-start-a-private-online-poker-club', '/guides/poker-arena', 'The decision before a club exists (law, app choice, unions, agents) against a walkthrough of Poker Arena; each links the other. The guide is synced from its own repository.'],
  ['/compare/smarter-poker-vs-bravo-poker-live', '/compare/smarter-poker-vs-live-poker-theory', 'Two different competitors that both have "live poker" in their name.'],
  ['/club-commander/vs-bravo-poker-live', '/club-commander/compare', 'One competitor in depth against a matrix of all three options by room type.'],
  ['/club-commander/best-poker-room-management-software', '/club-commander', 'A ranking of every system against our own product page.'],
  ['/club-commander/best-poker-room-management-software', '/club-commander/waitlist-software', 'A ranking of every system against one feature of ours.'],
  ['/club-commander/best-poker-room-management-software', '/club-commander/pricing', 'A ranking of every system against our price page.'],
  ['/club-commander/best-poker-room-management-software', '/club-commander/international', 'A ranking of every system against rooms outside the United States.'],
  ['/club-commander/best-poker-room-management-software', '/compare', 'One ranking against the index of every comparison.'],
  ['/club-commander/waitlist-software', '/compare', 'A product feature against the index of every comparison.'],
  ['/club-commander/pricing', '/compare', 'A price page against the index of every comparison.'],
  ['/club-commander/international', '/compare', 'Rooms outside the United States against the index of every comparison.'],
  ['/compare/best-poker-home-game-apps', '/club-commander/home-game-and-league-software', 'A ranking of apps against our own product page.'],
  ['/guides/how-to-run-a-poker-home-game-league', '/club-commander/home-game-and-league-software', 'How to run a league against a product page.'],
  ['/learn/stack-to-pot-ratio', '/learn/formulas/spr-commitment', 'A lesson in using it at the table against the reference card for the equation.'],
  ['/learn/minimum-defense-frequency', '/learn/formulas/minimum-defense-frequency', 'A lesson in using it at the table against the reference card for the equation.'],
  ['/learn/expected-value', '/learn/formulas/expected-value', 'A lesson in using it at the table against the reference card for the equation.'],
  ['/learn/final-table-icm', '/learn/tournament-stages/final-table-icm-combat', 'What ICM is worth at a final table against a stage by stage playbook.'],
  ['/learn/3-bet-sizing', '/learn/leaks/calling-3bets-out-of-position', 'Choosing a size against fixing a calling mistake.'],
  ['/learn/best-poker-players-of-all-time', '/learn/best-tournament-poker-players', 'All players against tournament players only.'],
  ['/learn/best-poker-players-of-all-time', '/learn/best-cash-game-poker-players', 'All players against cash game players only.'],
  ['/learn/roadmaps/home-game-host-to-club-commander-director', '/guides/manual/finding-and-hosting-a-home-game', 'A study plan for hosts against a chapter of the product manual.'],
  ['/compare/best-poker-dealer-toke-tracker-apps', '/features/poker-dealer-toke-tracker', 'A ranking of apps against our own product page.'],
  ['/compare/best-live-poker-room-finders', '/features/poker-near-me', 'A ranking of room finders against our own product page.'],
  ['/compare/best-free-poker-preflop-charts-and-range-trainers', '/guides/features/choosing-a-product-for-a-particular-job/chart-training', 'A ranking of products against how to test two of them yourself.'],
  ['/learn/big-blind-defense', '/learn/positions/bb', 'Which hands defend against a raise against everything about playing the seat.'],
  ['/learn/risk-of-ruin', '/learn/formulas/risk-of-ruin', 'A lesson in sizing a bankroll against the reference card for the equation.'],
  ['/learn/roadmaps/home-game-host-to-club-commander-director', '/guides/features/finding-and-hosting-a-home-game', 'A study plan for hosts against an index of product articles.'],
  ['/learn/famous-hands', '/guides/features/a-readers-map-of-the-learning-library/famous-hands', 'The archive itself against an article on how to study a hand in it.'],
  ['/learn/best-poker-players-of-all-time', '/guides/features/a-readers-map-of-the-learning-library/player-profiles-and-rankings', 'The ranking itself against an article on how to read it.'],
  ['/guides/research/live-poker-rooms', '/guides/research/live-poker-rooms-2026', 'The newest edition against the permanent page of one dated edition.'],
  ['/club-commander/vs-blind-valet', '/club-commander/vs-blinds-are-up', 'Two distinct competing home-game products: Blind Valet (web league software) vs. Blinds Are Up (standalone mobile blind timer app).'],
];
const pairKey = (a, b) => [a, b].sort().join(' | ');
const reviewed = new Map(REVIEWED.map(([a, b, reason]) => [pairKey(a, b), reason]));

// Whole families whose members differ by design, matched on both addresses.
const REVIEWED_FAMILIES = [
  { test: (a, b) => a.replace('/guides/features/', '') === b.replace('/guides/manual/', '') && a !== b, reason: 'A manual chapter and the index of the separate articles about it, in the synced field guides.' },
  { test: (a, b) => [a, b].every((r) => /^\/guides\/topics(\/|$)/.test(r)), reason: 'The letters of one A to Z index.' },
];
// Near matches inside a family of one page per thing (one HUD stat, one seat,
// one flop) name different things. An exact match in one is still a duplicate.
const ONE_PAGE_PER_THING = [
  /^\/learn\/hud-stats(\/|$)/, /^\/learn\/board-textures(\/|$)/, /^\/learn\/positions(\/|$)/,
  /^\/learn\/[a-z-]+-opening-range$/, /^\/guides\/features\//,
];

function duplicateIntents(pages) {
  const list = [...pages].map(([route, labels]) => ({
    route,
    labels: labels
      .flatMap((label) => [label, label.split(/[:(]/)[0]])
      .map(intentOf)
      .filter((intent) => intent.size > 1),
  }));
  const found = [];
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      const [a, b] = [list[i], list[j]];
      const score = closeness(a.labels, b.labels);
      if (score < TOO_CLOSE) continue;
      if (REVIEWED_FAMILIES.some(({ test: same }) => same(a.route, b.route) || same(b.route, a.route))) continue;
      if (score < 1 && ONE_PAGE_PER_THING.some((family) => family.test(a.route) && family.test(b.route))) continue;
      found.push({ key: pairKey(a.route, b.route), score });
    }
  }
  return found;
}

const PAGES = inventory();
const FOUND = duplicateIntents(PAGES);

test('no two pages answer the same search', () => {
  assert.ok(PAGES.size > 700, `the inventory found only ${PAGES.size} pages, so its readers are stale`);
  const duplicates = FOUND.filter(({ key }) => !reviewed.has(key)).map(({ key, score }) => `${key} (${score.toFixed(2)})`);
  assert.deepEqual(
    duplicates,
    [],
    'These pages compete for one search. Merge the weaker page into the stronger one in src/lib/seo/mergedPages.js, '
      + 'or, if they really answer different searches, add the pair to REVIEWED with the reason.'
  );
});

test('every reviewed pair is real, still close and carries its reason', () => {
  const close = new Set(FOUND.map(({ key }) => key));
  for (const [a, b, reason] of REVIEWED) {
    assert.ok(PAGES.has(a), `${a} is a page`);
    assert.ok(PAGES.has(b), `${b} is a page`);
    assert.ok(reason.length > 30, `${a} and ${b} say why both exist`);
    assert.ok(close.has(pairKey(a, b)), `${a} and ${b} are no longer close, so the entry can go`);
  }
  assert.equal(reviewed.size, REVIEWED.length, 'no pair is listed twice');
});

test('the check sees every pair that was merged on 2026-12-23', () => {
  const old = {
    '/compare/best-poker-room-management-software': 'Best Poker Room Management Software In 2026',
    '/compare/best-gto-poker-trainers': 'Best GTO Poker Trainers In 2026',
    '/compare/best-poker-bankroll-trackers': 'Best Poker Bankroll Trackers In 2026',
    '/compare/best-free-poker-apps-with-friends': 'Best Free Poker Apps To Play With Friends',
    '/compare/club-commander-vs-bravo-poker-live': 'Club Commander Vs Bravo Poker Live',
    '/compare/club-commander-vs-tablecaptain': 'Club Commander Vs TableCaptain',
    '/compare/best-poker-rooms-near-major-airports': 'Best Poker Rooms Near Major Airports',
    '/learn/best-poker-players': 'Best Poker Players Of All Time: Top 10',
    '/learn/pot-odds-made-simple': 'Pot Odds Made Simple',
  };
  for (const [from, title] of Object.entries(old)) {
    const { to } = mergedPageFor(from);
    const found = duplicateIntents(new Map([[from, [title]], [to, PAGES.get(to)]]));
    assert.deepEqual(found.map(({ key }) => key), [pairKey(from, to)], `${from} would be caught if it came back`);
  }
});

// ─── A merged address stays merged ─────────────────────────────────────────

function loadRedirects() {
  const load = Module._load;
  Module._load = function patched(request, ...rest) {
    if (request === '@ducanh2912/next-pwa') return { default: () => (config) => config };
    if (request === 'botid/next/config') return { withBotId: (config) => config };
    return load.call(this, request, ...rest);
  };
  try {
    return require('../next.config.js').redirects();
  } finally {
    Module._load = load;
  }
}
// A rule with `has` or `missing` applies to some requests only.
// Next matches a source in any case; vercel.json matches it exactly.
const redirects = [
  ...(await loadRedirects()).map((rule) => ({ ...rule, sensitive: false })),
  ...JSON.parse(read('vercel.json')).redirects.map((rule) => ({ ...rule, sensitive: true })),
]
  .filter((rule) => !rule.has && !rule.missing)
  .map((rule) => ({ ...rule, matches: pathToRegexp(rule.source, [], { sensitive: rule.sensitive }) }));
const redirectFor = (route) => redirects.find((rule) => rule.matches.test(route));

test('a merged address and its .md twin take one permanent hop to a page that exists', () => {
  assert.ok(MERGED_PAGES.length >= 9);
  assert.equal(new Set(MERGED_PAGES.map(({ from }) => from)).size, MERGED_PAGES.length, 'an address is merged once');
  for (const { from, to, label, reason } of MERGED_PAGES) {
    assert.ok(label && reason.length > 30, `${from} says what replaced it and why`);
    assert.ok(!PAGES.has(from), `${from} is not a page any more`);
    assert.ok(PAGES.has(to), `${to} is a page`);
    for (const twin of ['', '.md']) {
      const rule = redirectFor(`${from}${twin}`);
      assert.equal(rule?.destination, `${to}${twin}`, `${from}${twin} goes straight to the surviving page`);
      assert.equal(rule.permanent, true, `${from}${twin} is permanent`);
      assert.equal(redirectFor(`${to}${twin}`), undefined, `${to}${twin} does not redirect again`);
    }
  }
});

test('no redirect lands on another redirect', () => {
  const chains = redirects
    .filter(({ destination }) => destination.startsWith('/') && !destination.includes(':'))
    .map((rule) => ({ rule, next: redirectFor(rule.destination.split(/[?#]/)[0]) }))
    .filter(({ next }) => next)
    .map(({ rule, next }) => `${rule.source} -> ${rule.destination} -> ${next.destination}`);
  assert.deepEqual(chains, []);
});

test('no sitemap lists an address that redirects', () => {
  const listed = [...STATIC_PAGES, ...AUTHORITY_PAGES, ...GLOSSARY_PAGES].map((entry) => entry.path);
  assert.deepEqual(listed.filter(redirectFor), []);
  for (const { to } of MERGED_PAGES) assert.ok(listed.includes(to), `${to} is in a sitemap`);
});

test('nothing we publish links to an address that redirects', () => {
  // Literal links in pages, components, config and content.
  const topLevel = new Set(fs.readdirSync(path.join(ROOT, 'pages')).map((name) => name.replace(/\.[^.]+$/, '')));
  // The marketplace menus name the section, whose home is the Diamond Store;
  // both are app menus behind sign in, not links a search engine weighs.
  const allowed = new Set(['src/config/hamburgerMenus.js /hub/marketplace', 'src/config/world-footer-navigation.json /hub/marketplace']);
  const stale = extractLinks(ROOT, topLevel)
    .filter(({ link }) => redirectFor(link.split(/[?#]/)[0]))
    .map(({ file, link }) => `${file} ${link}`)
    .filter((entry) => !allowed.has(entry));
  assert.deepEqual([...new Set(stale)], []);

  // Any other mention of a merged address: absolute URLs, llms files, feeds, APIs, scripts.
  const retired = new RegExp(`(?:${MERGED_PAGES.map(({ from }) => from).join('|')})(?![a-z0-9-])`);
  const skip = new Set(['src/lib/seo/mergedPages.js', 'src/content/field-guides/bundle.json']);
  const mentions = ['pages', 'src', 'scripts', 'public']
    .flatMap(walk)
    .filter((file) => /\.(?:jsx?|mjs|cjs|tsx?|json|txt|xml|html|webmanifest|md)$/.test(file) && !skip.has(file))
    .filter((file) => retired.test(read(file)));
  assert.deepEqual(mentions, []);

  // The field guides are synced, so their old links are resolved on the way out.
  const hrefs = [];
  const collect = (value) => {
    if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === 'object') {
      if (typeof value.href === 'string') hrefs.push(value.href);
      Object.values(value).forEach(collect);
    }
  };
  for (const { file } of listGuideRoutes()) collect(loadGuide(file).blocks);
  assert.ok(hrefs.length > 1000, 'the guides carry links');
  assert.deepEqual(hrefs.filter((href) => mergedPageFor(href.split(/[?#]/)[0])), []);

  // A comparison that lists a merged one as related links the survivor.
  for (const page of COMPARE_PAGES) {
    const links = relatedComparisons(page);
    assert.ok(links.length >= 2, `${page.slug} still links related comparisons`);
    for (const { href } of links) assert.equal(redirectFor(href), undefined, `${page.slug} links ${href}`);
  }
});

test('an old link keeps its .md, query and hash', () => {
  assert.equal(liveAddress('/learn/pot-odds-made-simple.md?a=1#b'), '/learn/pot-odds.md?a=1#b');
  assert.equal(liveAddress('/learn/pot-odds'), '/learn/pot-odds');
  assert.equal(liveAddress('/learn/best-poker-players-of-all-time'), '/learn/best-poker-players-of-all-time');
});

test('the surviving page still says what the merged comparison said', () => {
  assert.equal(CARRIED_COMPARISONS.length, MERGED_PAGES.filter(({ from, retired }) => from.startsWith('/compare/') && !retired).length);
  for (const entry of CARRIED_COMPARISONS) {
    const { to } = mergedPageFor(comparePath(entry.slug));
    const carried = carriedComparisonFor(to);
    assert.ok(carried, `${to} carries ${entry.slug}`);
    const markdown = carriedComparisonMarkdown(carried).join('\n');
    const data = JSON.stringify(carried);
    for (const block of pageBlocks(entry)) {
      assert.ok(markdown.includes(block.text), `${to}.md keeps: ${block.text.slice(0, 60)}`);
      assert.ok(data.includes(JSON.stringify(block.text)), `${to} keeps: ${block.text.slice(0, 60)}`);
    }
    assert.equal(carried.table.rows.length, entry.table.products.length, `${to} keeps the whole table`);
    assert.ok(carried.sources.length >= 2, `${to} cites the sources`);
  }
  // Each kind of surviving page renders it, and the shared guide file does not
  // pull the corpus into the browser.
  for (const file of [
    'src/components/seo/AiFanOutGuidePage.jsx',
    'pages/club-commander/[slug].js',
    'pages/compare/best-free-online-poker-clubs-with-friends.js',
    'pages/poker-rooms/near-airport/index.js',
  ]) {
    const src = read(file);
    assert.match(src, /<CarriedComparison comparison=\{carried\} \/>/, `${file} renders the carried comparison`);
    assert.match(src, /carriedComparisonFor\(/, `${file} loads the carried comparison`);
  }
  assert.doesNotMatch(read('src/components/seo/AiFanOutGuidePage.jsx'), /^import .*carriedComparison\.mjs/m);
  assert.match(read('pages/api/compare-markdown.js'), /carriedComparisonMarkdown\(carriedComparisonFor\(/);
});
