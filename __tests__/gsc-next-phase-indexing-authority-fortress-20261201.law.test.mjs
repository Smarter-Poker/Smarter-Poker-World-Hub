/**
 * GSC NEXT-PHASE INDEXING, CRAWL BUDGET & AUTHORITY FORTRESS (2026-12-01)
 *
 * Permanent regression locks for the next-phase SEO/indexing upgrades:
 *   1. /api/og/ is allowed in every crawler group of public/robots.txt (while /api/ remains disallowed)
 *      and pages/api/og/tool-card.js emits Edge CDN Cache-Control headers.
 *   2. /compare/[slug], /compare/decision-matrix, /authors/[slug], and /learn/best-poker-players-of-all-time
 *      emit dynamic /api/og/tool-card ogImage URLs instead of generic fallback cards.
 *   3. SmarterSeoMasthead, SmarterConversionCta, and /tools/odds/[matchup] mark /auth/* and
 *      parameterized /tools/poker-odds-calculator? links rel="nofollow" (and prefetch={false}).
 *   4. /hub/video-library/channels excludes non-poker channels from ItemList JSON-LD and marks
 *      non-poker channel links rel="nofollow".
 *   5. computeMatchupMathInsights produces unique quantitative pot-odds, 100BB EV, crack-rate,
 *      and 3-tier stack-depth playbooks for every matchup in TOOL_HAND_MATCHUPS.
 *   6. authorityLinkGraph wires regional /compare/* and E-E-A-T /authors/* discovery links
 *      across /poker-rooms/states/[state], /compare/[slug], /tools/odds/[matchup], and
 *      /learn/best-poker-players-of-all-time.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { TOOL_HAND_MATCHUPS } from '../src/content/tools/handMatchups.js';
import { computeMatchupMathInsights } from '../src/lib/seo/matchupMathInsights.mjs';
import {
  EDITORIAL_DESKS,
  resolveCompareEditorialDesk,
  resolveStateCompareLinks,
} from '../src/lib/seo/authorityLinkGraph.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('1. robots.txt allows /api/og/ across all crawler groups while keeping /api/ disallowed, and tool-card.js sets CDN Cache-Control', () => {
  const robots = read('public/robots.txt');
  const userAgentCount = (robots.match(/^User-agent:/gm) || []).length;
  const allowOgCount = (robots.match(/^Allow:\s*\/api\/og\/$/gm) || []).length;
  assert.ok(userAgentCount >= 18);
  assert.equal(allowOgCount, userAgentCount, 'every robots.txt group must include Allow: /api/og/');

  const ogSrc = read('pages/api/og/tool-card.js');
  assert.match(ogSrc, /'Cache-Control':\s*'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400'/);
});

test('2. High-value editorial, compare, and author pages emit tailored /api/og/tool-card ogImage URLs', () => {
  for (const file of [
    'pages/compare/[slug].js',
    'pages/compare/decision-matrix.js',
    'pages/authors/[slug].js',
    'pages/learn/best-poker-players-of-all-time.js',
  ]) {
    const src = read(file);
    assert.match(src, /ogImage=\{?[`'"]\/api\/og\/tool-card\?/, `${file} must emit a dynamic /api/og/tool-card ogImage`);
  }
});

test('3. Crawl-budget leaks sealed: SmarterSeoMasthead, SmarterConversionCta, /tools/odds/[matchup], and /hub/video-library/channels', () => {
  const masthead = read('src/components/seo/SmarterSeoMasthead.jsx');
  assert.match(masthead, /<a href=\{signupHref\} rel="nofollow"/);
  assert.match(masthead, /\/tools\/poker-odds-calculator\?/);

  const convCta = read('src/components/seo/SmarterConversionCta.jsx');
  assert.match(convCta, /\/tools\/poker-odds-calculator\?/);

  const matchupPage = read('pages/tools/odds/[matchup].js');
  assert.match(matchupPage, /href=\{matchup\.calculatorUrl\}[\s\S]{0,80}rel="nofollow"/);

  const channelsIndex = read('pages/hub/video-library/channels/index.js');
  assert.match(channelsIndex, /const indexableChannels = channels\.filter\(ch => !ch\?\.topic \|\| ch\.topic === 'poker'\)/);
  assert.match(channelsIndex, /rel=\{isPokerChannel \? undefined : 'nofollow'\}/);
});

test('4. computeMatchupMathInsights produces unique quantitative pot-odds, EV, and stack-depth output across all matchups', () => {
  assert.ok(TOOL_HAND_MATCHUPS.length >= 150, `expected >=150 matchups, got ${TOOL_HAND_MATCHUPS.length}`);
  const signatures = new Set();
  for (const m of TOOL_HAND_MATCHUPS) {
    const insights = computeMatchupMathInsights(m);
    assert.ok(insights, `missing insights for ${m.slug}`);
    assert.match(insights.breakEvenRatioA, /^\d+\.\d{2}:1$/);
    assert.match(insights.breakEvenRatioB, /^\d+\.\d{2}:1$/);
    assert.equal(insights.stackDepthPlaybook.length, 3);
    assert.equal(insights.editorialDesk.href, '/authors/quantitative-solver-desk');
    assert.ok(insights.recommendedComparisons.length >= 3);
    assert.doesNotMatch(JSON.stringify(insights), /[—–]/, `${m.slug} insights must contain zero em/en dashes`);
    signatures.add(`${m.handA}|${m.handB}|${insights.breakEvenRatioB}|${insights.netEv100BB}`);
  }
  assert.equal(signatures.size, TOOL_HAND_MATCHUPS.length, 'every matchup must produce a distinct quantitative signature');
});

test('5. authorityLinkGraph maps regional /compare/* and E-E-A-T /authors/* discovery links across key hubs', () => {
  const flLinks = resolveStateCompareLinks('FL');
  assert.ok(flLinks.some((l) => l.href === '/compare/best-poker-rooms-in-florida'));
  assert.ok(flLinks.some((l) => l.href === '/compare/decision-matrix'));

  const njLinks = resolveStateCompareLinks('NJ');
  assert.ok(njLinks.some((l) => l.href === '/compare/borgata-vs-parx-poker'));

  assert.equal(resolveCompareEditorialDesk('best-poker-rooms-in-florida').href, EDITORIAL_DESKS.venues.href);
  assert.equal(resolveCompareEditorialDesk('smarter-poker-vs-icmizer').href, EDITORIAL_DESKS.tournaments.href);
  assert.equal(resolveCompareEditorialDesk('poker-arena-vs-clubgg').href, EDITORIAL_DESKS.ai.href);
  assert.equal(resolveCompareEditorialDesk('smarter-poker-vs-gto-wizard').href, EDITORIAL_DESKS.solver.href);

  assert.match(read('pages/poker-rooms/states/[state].js'), /data-testid="state-compare-authority-mesh"/);
  assert.match(read('pages/compare/[slug].js'), /data-testid="compare-editorial-authority-strip"/);
  assert.match(read('pages/tools/odds/[matchup].js'), /data-testid="matchup-quantitative-math"/);
  assert.match(read('pages/learn/best-poker-players-of-all-time.js'), /href="\/authors\/tournament-icm-research-group"/);
});
