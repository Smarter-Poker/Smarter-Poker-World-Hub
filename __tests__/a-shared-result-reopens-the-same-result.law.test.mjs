/**
 * Shared results (2026-12-23).
 *
 * What broke:
 *  - A shared odds-calculator link reopened on a different percentage from the
 *    one that was shared, and its preview was the tool's generic picture.
 *  - A shared trivia score linked to the address of its SVG picture: a bare
 *    file, with no page and no preview on any social site.
 *  - Every calculator that did have a result picture named the bare tool in
 *    og:url, and Facebook and LinkedIn preview the page og:url names.
 *
 * Why: the engine dealt from Math.random, the odds page set a fixed picture and
 * its hand parameters (h0, h1...) were never in SEOHead's list, trivia had no
 * result page to link to, and og:url was derived from the canonical.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { calculateEquity, sortHandHighToLow } from '../src/lib/poker/pokerOddsEngine.js';
import { parseCardListFromParam } from '../src/lib/poker/oddsPermalink.js';

const require = createRequire(import.meta.url);
const React = require('react');
const ts = require('typescript');
const { create, act } = require('react-test-renderer');
const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const odds = () => import('../src/lib/poker/oddsShareSpot.mjs');
const trivia = () => import('../src/lib/trivia/triviaShare.mjs');

const PLO5 = { game: 'plo5', h0: 'As,Ah,Js,10h,9c', h1: 'Ks,Kh,Qs,Jh,10d' };
const PLO6 = { game: 'plo6', h0: 'As,Ah,Js,10h,9c,8d', h1: 'Ks,Kh,Qs,Jh,10d,9s', board: '2c,7d,Qh' };
const ID = '28aab195-cd29-4cc9-80e4-11feca8cb930';

/** SEOHead's real output for a route and query. */
async function head(pathname, query, props) {
  const { outputText } = ts.transpileModule(read('src/components/seo/SEOHead.js'), {
    fileName: 'SEOHead.jsx',
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const real = {};
  for (const m of outputText.matchAll(/require\("([^"]+)"\)/g)) {
    const name = m[1];
    if (name === 'react/jsx-runtime' || name === 'react') real[name] = require(name);
    else if (name === 'next/router') real[name] = { useRouter: () => ({ pathname, query }) };
    else if (name === 'next/head') real[name] = { __esModule: true, default: ({ children }) => children };
    else if (name.includes('commander-shared')) {
      real[name] = {
        __esModule: true, schemas: {},
        default: ({ children, ogImage }) => React.createElement(React.Fragment, null, React.createElement('meta', { property: 'og:image', content: ogImage }), children),
        normalizeCanonicalUrl: (u) => u,
      };
    } else real[name] = await import(path.join(ROOT, 'src/components/seo', /\.\w+$/.test(name) ? name : `${name}.js`));
  }
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', outputText)((n) => real[n], mod, mod.exports);
  let tree;
  await act(async () => { tree = create(React.createElement(mod.exports.default, { title: 'T', description: 'D', ...props })); });
  const value = (property) => tree.root.findAll((n) => n.type === 'meta' && n.props.property === property).at(-1)?.props.content;
  return { image: value('og:image'), url: value('og:url') };
}

test('the same cards always give the same estimate', () => {
  const run = () => calculateEquity({
    game: 'plo5', hands: [PLO5.h0, PLO5.h1].map(parseCardListFromParam), iterations: 1500,
  }).map((r) => r.equity);
  assert.deepEqual(run(), run());
});

test('the deterministic deals are still fair: aces against kings is close to the exact 82%', () => {
  const [aces] = calculateEquity({ game: 'nlhe', hands: ['AsAh', 'KdKc'].map(parseCardListFromParam), iterations: 10000 });
  assert.ok(Math.abs(aces.equity - 81.95) < 1.6, `${aces.equity}`); // exact 81.946; four standard errors
});

test('a PLO5 or PLO6 link round-trips, and a link cannot smuggle in cards or text', async () => {
  const { parseOddsShareQuery, buildOddsShareQuery, isCompleteOddsSpot } = await odds();
  for (const query of [PLO5, PLO6]) {
    const spot = parseOddsShareQuery(query);
    assert.ok(isCompleteOddsSpot(spot));
    assert.deepEqual(parseOddsShareQuery(Object.fromEntries(new URLSearchParams(buildOddsShareQuery(spot)))), spot);
  }
  assert.equal(parseOddsShareQuery({ utm_source: 'x' }), null);
  assert.equal(parseOddsShareQuery({ game: '__proto__' }), null);
  const hostile = parseOddsShareQuery({ game: 'plo5', h0: 'As,As,<script>,Ah,Kd', h1: 'As,Qd', h2: '2c', h3: '3c', h4: '4c' });
  assert.deepEqual(hostile.hands[0].map((c) => c.id).length, 3, 'one ace of spades, no text');
  assert.equal(hostile.hands.length, 4, 'four players is the PLO5 limit');
  assert.equal(isCompleteOddsSpot(hostile), false);
});

test('the preview picture shows the result the calculator shows', async () => {
  const { buildOddsShareCard } = await odds();
  for (const query of [PLO5, PLO6]) {
    const card = buildOddsShareCard({ ...query, result: 'POISON', title: 'POISON' });
    const shown = calculateEquity({
      game: query.game,
      // The page keeps a hand sorted, whatever order it was picked in.
      hands: [query.h0, query.h1].map((h) => sortHandHighToLow(parseCardListFromParam(h))),
      board: parseCardListFromParam(query.board),
      iterations: 10000,
    }).map((r) => `${r.equity.toFixed(1)}%`);
    assert.deepEqual(card.metrics.map((m) => m.value), shown, 'the picture and the page agree to the digit');
    assert.ok(card.title.startsWith(query.game.toUpperCase()));
    assert.ok(!JSON.stringify(card).includes('POISON'));
  }
  assert.equal(buildOddsShareCard({ game: 'plo5', h0: 'As,Ah' }), null, 'half a hand has no result');
});

test('a shared result names itself in og:url and its own picture; the bare tool does neither', async () => {
  const shared = await head('/tools/poker-odds-calculator', PLO5, { canonical: 'https://smarter.poker/tools/poker-odds-calculator' });
  const image = new URL(shared.image);
  assert.equal(image.searchParams.get('tool'), 'poker-odds-calculator');
  assert.equal(image.searchParams.get('h0'), PLO5.h0);
  assert.equal(new URL(shared.url).searchParams.get('h1'), PLO5.h1);

  const potOdds = await head('/tools/pot-odds-calculator', { pot: '100', bet: '50' }, { canonical: 'https://smarter.poker/tools/pot-odds-calculator' });
  assert.equal(potOdds.url, 'https://smarter.poker/tools/pot-odds-calculator?pot=100&bet=50');

  const bare = await head('/tools/poker-odds-calculator', { utm_source: 'x' }, { canonical: 'https://smarter.poker/tools/poker-odds-calculator' });
  assert.equal(bare.url, undefined, 'the shared component keeps og:url on the tool');
});

test('the odds page always shares the /tools/ link and stays canonical to the tool', () => {
  const src = read('pages/hub/poker-tools.js');
  assert.match(src, /`https:\/\/smarter\.poker\/tools\/poker-odds-calculator\?\$\{buildOddsShareQuery\(/);
  assert.match(src, /effectiveCanonical = router\.pathname === '\/tools\/poker-odds-calculator' \? 'https:\/\/smarter\.poker\/tools\/poker-odds-calculator'/);
});

test('a trivia link names a settled record and nothing else', async () => {
  const { triviaRecordFromQuery, triviaSharePath, triviaShareImage, buildTriviaShareCard } = await trivia();
  assert.deepEqual(triviaRecordFromQuery({ session: ID, score: '20' }), { session: ID });
  assert.equal(triviaRecordFromQuery({ session: '1; drop table' }), null);
  assert.equal(triviaRecordFromQuery({ tournament: ID }), null, 'a tournament needs its entry');
  assert.equal(triviaSharePath({ session: ID }), `/share/trivia?session=${ID}`);
  assert.equal(triviaShareImage({ match: ID }), `/api/og/tool-card?tool=trivia-result&match=${ID}`);
  assert.equal(buildTriviaShareCard({ mode: 'daily', score: 9, total: 10 }), null, 'an unverified card is never drawn');
  const card = buildTriviaShareCard({ mode: 'daily', score: 9, total: 10, player: 'Ana', verified: true });
  assert.equal(card.title, 'Daily Trivia: 9 Of 10');
});

test('the trivia picture reads the settled record, and a failed read is neither invented nor cached', async () => {
  const { outputText } = ts.transpileModule(read('pages/api/og/tool-card.js'), {
    fileName: 'tool-card.jsx',
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const mocks = {
    solvedSpotEngine: await import('../src/lib/seo/solvedSpotEngine.js'), oddsShareSpot: await odds(), triviaShare: await trivia(),
    '@vercel/og': { ImageResponse: class { constructor(element, options) { Object.assign(this, { element, options }); } } },
  };
  const mod = { exports: {} };
  const asked = [];
  let reply = { ok: true, json: async () => ({ mode: 'daily', score: 9, total: 10, player: 'Ana', verified: true }) };
  new Function('require', 'module', 'exports', 'fetch', outputText)(
    (name) => (name.startsWith('react') ? require(name) : mocks[Object.keys(mocks).find((k) => name.includes(k))]),
    mod, mod.exports, async (url) => { asked.push(url); return reply; },
  );
  const url = `https://smarter.poker/api/og/tool-card?tool=trivia-result&session=${ID}&score=99`;
  const good = await mod.exports.default({ url });
  assert.equal(asked[0], `https://smarter.poker/api/trivia/og-result-card?format=json&sessionId=${ID}`);
  assert.ok(JSON.stringify(good.element).includes('Daily Trivia: 9 Of 10'));
  assert.match(good.options.headers['Cache-Control'], /s-maxage=604800/);
  reply = { ok: false };
  const missing = await mod.exports.default({ url });
  assert.ok(!JSON.stringify(missing.element).includes('99 Of'));
  assert.equal(missing.options.headers['Cache-Control'], 'no-store');
});

test('every trivia share button hands out the result page, never the picture file', async () => {
  const modal = read('src/components/trivia/ShareResultCardModal.jsx');
  assert.match(modal, /writeText\(resultPageUrl\)/);
  assert.doesNotMatch(modal, /absoluteCardUrl/);
  const { shareResult } = await import('../src/lib/trivia/shareResult.js');
  const before = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  let text = '';
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: async (t) => { text = t; } } } });
  try {
    await shareResult({ mode: 'Mixed', score: 7, total: 10, sessionId: ID });
  } finally {
    Object.defineProperty(globalThis, 'navigator', before);
  }
  assert.ok(text.includes(`https://smarter.poker/share/trivia?session=${ID}`));
  for (const mode of ['survival-game', 'endless', 'mixed']) {
    assert.match(read(`pages/hub/trivia/${mode}.js`), /shareResult\(\{\s*sessionId: serverResultRef\.current\?\.sessionId/);
  }
});

test('a result page is not a search result, and no sitemap lists one', () => {
  const page = read('pages/share/trivia.js');
  assert.match(page, /X-Robots-Tag', 'noindex/);
  assert.match(page, /^\s*noindex$/m);
  assert.doesNotMatch(read('src/lib/seo/sitemapBuilders.mjs'), /share\/trivia/);
});
